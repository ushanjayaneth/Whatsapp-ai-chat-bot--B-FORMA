import { ForbiddenException, HttpException, Inject, Injectable, NotFoundException, UnauthorizedException, ConflictException } from '@nestjs/common';
import QRCode from 'qrcode';
import {
  ALL_PERMISSIONS,
  type ChangePasswordInput,
  type LoginInput,
  type LoginResultDto,
  type MeDto,
  type MfaEnabledDto,
  type MfaSetupDto,
  type Permission,
  type RoleKey,
  type SessionDto,
  type UpdateProfileInput,
} from '@forma/shared';
import { AuditService, type AuditActor } from '../audit/audit.service';
import { CryptoService } from '../common/crypto.service';
import { RateLimitService } from '../common/rate-limit.service';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';
import { RECOVERY_CODE_PATTERN, generateRecoveryCodes, generateTotpSecret, otpauthUrl, verifyTotp } from './totp';
import { asLocale, requiresMfa, toUserDto } from './user-mapper';

export interface ClientInfo {
  ip: string | null;
  userAgent: string | null;
  requestId: string;
}

const ISSUER = 'FORMA AI Sales';
const PERMISSION_SET = new Set<string>(ALL_PERMISSIONS);
const mfaAad = (userId: string) => `mfa:${userId}`;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly rateLimit: RateLimitService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /* ------------------------------------------------------------- sign in */

  async login(input: LoginInput, client: ClientInfo): Promise<{ result: LoginResultDto; token: string; expiresAt: Date }> {
    const ipKey = `login:ip:${client.ip ?? 'unknown'}`;
    const emailKey = `login:email:${this.crypto.sha256(input.email)}`;
    if (await this.rateLimit.isBlocked(ipKey, this.env.rateLimit.loginPer15Min, { failOpen: false })) {
      throw new HttpException({ statusCode: 429, error: 'rate_limited', message: 'Too many sign-in attempts. Please wait a few minutes and try again.' }, 429);
    }

    const user = await this.prisma.db.user.findUnique({
      where: { email: input.email },
      include: { role: { select: { key: true } }, tenant: { select: { status: true } } },
    });

    if (!user) {
      // Same behaviour as a real account: lock after repeated attempts and burn the same time hashing.
      if (await this.rateLimit.isBlocked(emailKey, this.env.loginMaxFailures, { failOpen: false })) throw this.locked(this.env.loginLockMs);
      await this.passwords.verifyDummy(input.password);
      await this.rateLimit.hit(ipKey, this.env.rateLimit.loginPer15Min, 900, { failOpen: false });
      await this.rateLimit.hit(emailKey, this.env.loginMaxFailures, Math.ceil(this.env.loginLockMs / 1000), { failOpen: false });
      await this.audit.recordStandalone(this.actor(null, null, client), { action: 'auth.login.failed', metadata: { reason: 'unknown_account' } });
      throw this.invalidCredentials();
    }

    const actor = this.actor(user.id, user.tenantId, client);
    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      await this.audit.recordStandalone(actor, { action: 'auth.login.blocked', metadata: { reason: 'locked' } });
      throw this.locked(user.lockedUntil.getTime() - now.getTime());
    }

    if (!(await this.passwords.verify(user.passwordHash, input.password))) {
      await this.rateLimit.hit(ipKey, this.env.rateLimit.loginPer15Min, 900, { failOpen: false });
      await this.registerFailure(user.id, actor, 'wrong_password');
      throw this.invalidCredentials();
    }

    if (user.status !== 'ACTIVE') {
      await this.audit.recordStandalone(actor, { action: 'auth.login.blocked', metadata: { reason: 'user_disabled' } });
      throw this.invalidCredentials();
    }
    if (user.tenant?.status === 'SUSPENDED') {
      await this.audit.recordStandalone(actor, { action: 'auth.login.blocked', metadata: { reason: 'tenant_suspended' } });
      throw new ForbiddenException({ statusCode: 403, error: 'tenant_suspended', message: 'This business account is suspended. Please contact FORMA support.' });
    }

    if (user.failedLoginCount > 0 || user.lockedUntil) {
      await this.prisma.db.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null } });
    }

    const session = await this.sessions.create({
      userId: user.id,
      tenantId: user.tenantId,
      mfaVerified: !user.mfaEnabled,
      ip: client.ip,
      userAgent: client.userAgent,
    });

    if (user.mfaEnabled) {
      await this.audit.recordStandalone(actor, { action: 'auth.login.password_ok', metadata: { mfa: 'required' } });
      return { result: { status: 'mfa_required' }, token: session.token, expiresAt: session.expiresAt };
    }

    await this.completeSignIn(user.id, actor, false);
    return { result: { status: 'ok', me: await this.buildMe(user.id, session.id) }, token: session.token, expiresAt: session.expiresAt };
  }

  /** Second step of sign-in: a 6-digit authenticator code or a one-time recovery code. */
  async verifyMfa(sessionId: string, userId: string, code: string, client: ClientInfo): Promise<{ me: MeDto; token: string; expiresAt: Date }> {
    const user = await this.prisma.db.user.findUniqueOrThrow({ where: { id: userId } });
    const actor = this.actor(user.id, user.tenantId, client);
    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) throw this.locked(user.lockedUntil.getTime() - now.getTime());
    if (!user.mfaEnabled) throw new ConflictException({ statusCode: 409, error: 'conflict', message: 'Two-step verification is not turned on for this account' });

    const result = await this.consumeSecondFactor(user, code);
    if (!result.ok) {
      await this.registerFailure(user.id, actor, 'wrong_mfa_code');
      throw new UnauthorizedException({ statusCode: 401, error: 'invalid_code', message: 'That code is not correct or has already been used' });
    }

    if (user.failedLoginCount > 0) await this.prisma.db.user.update({ where: { id: user.id }, data: { failedLoginCount: 0 } });
    // A new cookie value now that the session gained privileges (prevents session fixation).
    const token = await this.sessions.rotate(sessionId, { mfaVerified: true });
    await this.completeSignIn(user.id, actor, result.usedRecoveryCode);
    const expiresAt = (await this.prisma.db.session.findUniqueOrThrow({ where: { id: sessionId }, select: { expiresAt: true } })).expiresAt;
    return { me: await this.buildMe(user.id, sessionId), token, expiresAt };
  }

  async logout(auth: { userId: string; tenantId: string | null; sessionId: string }, client: ClientInfo): Promise<void> {
    await this.sessions.revoke(auth.sessionId);
    await this.audit.recordStandalone(this.actor(auth.userId, auth.tenantId, client), { action: 'auth.logout' });
  }

  /* ----------------------------------------------------------- identity */

  async me(userId: string, sessionId: string): Promise<MeDto> {
    return this.buildMe(userId, sessionId);
  }

  async updateProfile(userId: string, sessionId: string, input: UpdateProfileInput): Promise<MeDto> {
    await this.prisma.db.user.update({
      where: { id: userId },
      data: { ...(input.name === undefined ? {} : { name: input.name }), ...(input.locale === undefined ? {} : { locale: input.locale }) },
    });
    return this.buildMe(userId, sessionId);
  }

  async changePassword(
    auth: { userId: string; tenantId: string | null; sessionId: string },
    input: ChangePasswordInput,
    client: ClientInfo,
  ): Promise<{ otherSessionsEnded: number }> {
    const user = await this.prisma.db.user.findUniqueOrThrow({ where: { id: auth.userId } });
    const actor = this.actor(user.id, user.tenantId, client);
    if (!(await this.passwords.verify(user.passwordHash, input.currentPassword))) {
      await this.registerFailure(user.id, actor, 'wrong_current_password');
      throw new UnauthorizedException({ statusCode: 401, error: 'invalid_credentials', message: 'Your current password is not correct' });
    }
    if (input.currentPassword === input.newPassword) {
      throw new HttpException({ statusCode: 422, error: 'unprocessable', message: 'Choose a password you have not used just now' }, 422);
    }
    await this.prisma.db.user.update({
      where: { id: user.id },
      data: { passwordHash: await this.passwords.hash(input.newPassword), passwordChangedAt: new Date() },
    });
    const ended = await this.sessions.revokeOthers(user.id, auth.sessionId);
    await this.audit.recordStandalone(actor, { action: 'auth.password.changed', entityType: 'user', entityId: user.id, metadata: { otherSessionsEnded: ended } });
    return { otherSessionsEnded: ended };
  }

  /* ---------------------------------------------------------------- MFA */

  async mfaSetup(auth: { userId: string; tenantId: string | null }, client: ClientInfo): Promise<MfaSetupDto> {
    const user = await this.prisma.db.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (user.mfaEnabled) throw new ConflictException({ statusCode: 409, error: 'conflict', message: 'Two-step verification is already turned on' });
    const secret = generateTotpSecret();
    await this.prisma.db.user.update({ where: { id: user.id }, data: { mfaPendingSecretEnc: this.crypto.encrypt(secret, mfaAad(user.id)) } });
    await this.audit.recordStandalone(this.actor(user.id, user.tenantId, client), { action: 'auth.mfa.setup_started' });
    const url = otpauthUrl({ issuer: ISSUER, account: user.email, secret });
    return { secret, otpauthUrl: url, qrDataUrl: await QRCode.toDataURL(url, { margin: 1, width: 224, errorCorrectionLevel: 'M' }) };
  }

  async mfaEnable(auth: { userId: string; tenantId: string | null; sessionId: string }, code: string, client: ClientInfo): Promise<MfaEnabledDto> {
    const user = await this.prisma.db.user.findUniqueOrThrow({ where: { id: auth.userId } });
    const actor = this.actor(user.id, user.tenantId, client);
    if (user.mfaEnabled) throw new ConflictException({ statusCode: 409, error: 'conflict', message: 'Two-step verification is already turned on' });
    if (!user.mfaPendingSecretEnc) throw new HttpException({ statusCode: 422, error: 'unprocessable', message: 'Start the setup first to get a QR code' }, 422);

    const secret = this.crypto.decrypt(user.mfaPendingSecretEnc, mfaAad(user.id));
    const step = verifyTotp(secret, code, Date.now());
    if (step === null) {
      await this.registerFailure(user.id, actor, 'wrong_mfa_enrol_code');
      throw new UnauthorizedException({ statusCode: 401, error: 'invalid_code', message: 'That code is not correct. Check the time on your phone and try again' });
    }

    const recoveryCodes = generateRecoveryCodes();
    await this.prisma.db.user.update({
      where: { id: user.id },
      data: {
        mfaEnabled: true,
        mfaSecretEnc: user.mfaPendingSecretEnc,
        mfaPendingSecretEnc: null,
        mfaLastUsedStep: step,
        mfaRecoveryHashes: recoveryCodes.map((c) => this.recoveryHash(user.id, c)),
        failedLoginCount: 0,
      },
    });
    await this.prisma.db.session.update({ where: { id: auth.sessionId }, data: { mfaVerified: true } });
    await this.audit.recordStandalone(actor, { action: 'auth.mfa.enabled', entityType: 'user', entityId: user.id });
    return { recoveryCodes };
  }

  async mfaDisable(
    auth: { userId: string; tenantId: string | null; sessionId: string; role: RoleKey },
    input: { password: string; code: string },
    client: ClientInfo,
  ): Promise<void> {
    if (requiresMfa(auth.role)) {
      throw new ForbiddenException({ statusCode: 403, error: 'forbidden', message: 'Two-step verification is required for your role and cannot be turned off' });
    }
    const user = await this.prisma.db.user.findUniqueOrThrow({ where: { id: auth.userId } });
    const actor = this.actor(user.id, user.tenantId, client);
    if (!user.mfaEnabled) throw new ConflictException({ statusCode: 409, error: 'conflict', message: 'Two-step verification is not turned on' });
    if (!(await this.passwords.verify(user.passwordHash, input.password))) {
      await this.registerFailure(user.id, actor, 'wrong_password_on_mfa_disable');
      throw new UnauthorizedException({ statusCode: 401, error: 'invalid_credentials', message: 'Your password is not correct' });
    }
    if (!(await this.consumeSecondFactor(user, input.code)).ok) {
      await this.registerFailure(user.id, actor, 'wrong_mfa_code_on_disable');
      throw new UnauthorizedException({ statusCode: 401, error: 'invalid_code', message: 'That code is not correct or has already been used' });
    }
    await this.prisma.db.user.update({
      where: { id: user.id },
      data: { mfaEnabled: false, mfaSecretEnc: null, mfaPendingSecretEnc: null, mfaRecoveryHashes: [], mfaLastUsedStep: null },
    });
    const ended = await this.sessions.revokeOthers(user.id, auth.sessionId);
    await this.audit.recordStandalone(actor, { action: 'auth.mfa.disabled', entityType: 'user', entityId: user.id, metadata: { otherSessionsEnded: ended } });
  }

  /* ----------------------------------------------------------- sessions */

  async listSessions(userId: string, currentSessionId: string): Promise<SessionDto[]> {
    const rows = await this.sessions.listActive(userId);
    return rows.map((s) => ({
      id: s.id,
      createdAt: s.createdAt.toISOString(),
      lastSeenAt: s.lastSeenAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      ip: s.ip,
      userAgent: s.userAgent,
      current: s.id === currentSessionId,
    }));
  }

  async revokeSession(auth: { userId: string; tenantId: string | null; sessionId: string }, id: string, client: ClientInfo): Promise<void> {
    const res = await this.prisma.db.session.updateMany({ where: { id, userId: auth.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (res.count === 0) throw new NotFoundException({ statusCode: 404, error: 'not_found', message: 'That session was not found' });
    await this.audit.recordStandalone(this.actor(auth.userId, auth.tenantId, client), { action: 'auth.session.revoked', entityType: 'session', entityId: id });
  }

  async revokeOtherSessions(auth: { userId: string; tenantId: string | null; sessionId: string }, client: ClientInfo): Promise<number> {
    const ended = await this.sessions.revokeOthers(auth.userId, auth.sessionId);
    await this.audit.recordStandalone(this.actor(auth.userId, auth.tenantId, client), { action: 'auth.session.revoked_others', metadata: { ended } });
    return ended;
  }

  /* ------------------------------------------------------------ helpers */

  private async buildMe(userId: string, sessionId: string): Promise<MeDto> {
    const u = await this.prisma.db.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        role: { include: { permissions: { include: { permission: { select: { key: true } } } } } },
        tenant: true,
      },
    });
    const role = u.role.key as RoleKey;
    return {
      user: toUserDto(u, role),
      tenant: u.tenant
        ? {
            id: u.tenant.id,
            name: u.tenant.name,
            slug: u.tenant.slug,
            timezone: u.tenant.timezone,
            currency: u.tenant.currency,
            defaultLocale: asLocale(u.tenant.defaultLocale),
          }
        : null,
      permissions: u.role.permissions.map((p) => p.permission.key).filter((k): k is Permission => PERMISSION_SET.has(k)).sort(),
      csrfToken: this.sessions.csrfToken(sessionId),
      mfaSetupRequired: requiresMfa(role) && !u.mfaEnabled,
      simulatorEnabled: this.env.simulatorEnabled,
    };
  }

  private async completeSignIn(userId: string, actor: AuditActor, usedRecoveryCode: boolean): Promise<void> {
    await this.prisma.db.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
    await this.audit.recordStandalone(actor, { action: 'auth.login.success', metadata: usedRecoveryCode ? { recoveryCodeUsed: true } : undefined });
  }

  /**
   * Accepts a TOTP code (each 30-second step only once) or a recovery code (each only once). Both are consumed with a
   * single conditional UPDATE, so two simultaneous attempts with the same code cannot both succeed.
   */
  private async consumeSecondFactor(
    user: { id: string; mfaSecretEnc: string | null },
    rawCode: string,
  ): Promise<{ ok: boolean; usedRecoveryCode: boolean }> {
    const code = rawCode.trim();
    if (/^\d{6}$/.test(code)) {
      if (!user.mfaSecretEnc) return { ok: false, usedRecoveryCode: false };
      const step = verifyTotp(this.crypto.decrypt(user.mfaSecretEnc, mfaAad(user.id)), code, Date.now());
      if (step === null) return { ok: false, usedRecoveryCode: false };
      const res = await this.prisma.db.user.updateMany({
        where: { id: user.id, OR: [{ mfaLastUsedStep: null }, { mfaLastUsedStep: { lt: step } }] },
        data: { mfaLastUsedStep: step },
      });
      return { ok: res.count === 1, usedRecoveryCode: false };
    }
    if (RECOVERY_CODE_PATTERN.test(code)) {
      const hash = this.recoveryHash(user.id, code);
      const removed = await this.prisma.db.$executeRaw`
        UPDATE users SET mfa_recovery_hashes = array_remove(mfa_recovery_hashes, ${hash})
        WHERE id = ${user.id}::uuid AND ${hash} = ANY(mfa_recovery_hashes)`;
      return { ok: removed === 1, usedRecoveryCode: removed === 1 };
    }
    return { ok: false, usedRecoveryCode: false };
  }

  private recoveryHash(userId: string, code: string): string {
    return this.crypto.hmac(`recovery:${userId}:${code.toLowerCase()}`);
  }

  /** Counts a failed attempt and locks the account for a while once the limit is reached. */
  private async registerFailure(userId: string, actor: AuditActor, reason: string): Promise<void> {
    const row = await this.prisma.db.user.update({
      where: { id: userId },
      data: { failedLoginCount: { increment: 1 } },
      select: { failedLoginCount: true },
    });
    let locked = false;
    if (row.failedLoginCount >= this.env.loginMaxFailures) {
      locked = true;
      await this.prisma.db.user.update({
        where: { id: userId },
        data: { lockedUntil: new Date(Date.now() + this.env.loginLockMs), failedLoginCount: 0 },
      });
    }
    await this.audit.recordStandalone(actor, { action: locked ? 'auth.account.locked' : 'auth.login.failed', metadata: { reason } });
  }

  private actor(userId: string | null, tenantId: string | null, client: ClientInfo): AuditActor {
    return { userId, tenantId, ip: client.ip, userAgent: client.userAgent, requestId: client.requestId };
  }

  private invalidCredentials(): UnauthorizedException {
    return new UnauthorizedException({ statusCode: 401, error: 'invalid_credentials', message: 'Email or password is not correct' });
  }

  private locked(remainingMs: number): HttpException {
    const minutes = Math.max(1, Math.ceil(remainingMs / 60_000));
    return new HttpException(
      { statusCode: 423, error: 'locked', message: `Too many failed attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.` },
      423,
    );
  }
}
