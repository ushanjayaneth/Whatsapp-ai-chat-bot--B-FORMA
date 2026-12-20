import { Inject, Injectable } from '@nestjs/common';
import { ALL_PERMISSIONS, ROLE_KEYS, type Locale, type Permission, type RoleKey } from '@forma/shared';
import { ENV, type Env } from '../config/env';
import { CryptoService } from '../common/crypto.service';
import { PrismaService } from '../prisma/prisma.service';

/** Name of the HttpOnly session cookie. The cookie holds a random token; the database stores only its SHA-256. */
export const SESSION_COOKIE = 'forma_sid';

export interface ResolvedSession {
  sessionId: string;
  userId: string;
  tenantId: string | null;
  mfaVerified: boolean;
  expiresAt: Date;
  role: RoleKey;
  permissions: Permission[];
  user: { name: string; email: string; locale: Locale; mfaEnabled: boolean };
  tenantStatus: 'ACTIVE' | 'SUSPENDED' | null;
}

const PERMISSION_SET = new Set<string>(ALL_PERMISSIONS);
const ROLE_SET = new Set<string>(ROLE_KEYS);

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async create(input: {
    userId: string;
    tenantId: string | null;
    mfaVerified: boolean;
    ip: string | null;
    userAgent: string | null;
  }): Promise<{ id: string; token: string; expiresAt: Date }> {
    const token = this.crypto.token();
    const expiresAt = new Date(Date.now() + this.env.sessionAbsoluteMs);
    const row = await this.prisma.db.session.create({
      data: {
        userId: input.userId,
        tenantId: input.tenantId,
        tokenHash: this.crypto.sha256(token),
        mfaVerified: input.mfaVerified,
        expiresAt,
        ip: input.ip,
        userAgent: input.userAgent?.slice(0, 300) ?? null,
      },
      select: { id: true },
    });
    return { id: row.id, token, expiresAt };
  }

  /** Returns the live session for a cookie token, or null when it is unknown, revoked, expired or idle for too long. */
  async resolve(token: string): Promise<ResolvedSession | null> {
    const row = await this.prisma.db.session.findUnique({
      where: { tokenHash: this.crypto.sha256(token) },
      include: {
        user: {
          include: {
            role: { include: { permissions: { include: { permission: { select: { key: true } } } } } },
            tenant: { select: { status: true } },
          },
        },
      },
    });
    const now = Date.now();
    if (!row || row.revokedAt || row.expiresAt.getTime() <= now) return null;
    if (now - row.lastSeenAt.getTime() > this.env.sessionIdleMs) return null;
    if (row.user.status !== 'ACTIVE') return null;
    const role = row.user.role.key;
    if (!ROLE_SET.has(role)) return null;

    // Touch at most once a minute so reading a page does not write to the database every time.
    if (now - row.lastSeenAt.getTime() > 60_000) {
      void this.prisma.db.session.update({ where: { id: row.id }, data: { lastSeenAt: new Date(now) } }).catch(() => undefined);
    }

    return {
      sessionId: row.id,
      userId: row.userId,
      tenantId: row.user.tenantId,
      mfaVerified: row.mfaVerified,
      expiresAt: row.expiresAt,
      role: role as RoleKey,
      permissions: row.user.role.permissions.map((p) => p.permission.key).filter((k): k is Permission => PERMISSION_SET.has(k)),
      user: {
        name: row.user.name,
        email: row.user.email,
        locale: row.user.locale === 'si' ? 'si' : 'en',
        mfaEnabled: row.user.mfaEnabled,
      },
      tenantStatus: row.user.tenant ? row.user.tenant.status : null,
    };
  }

  /** CSRF token bound to the session: HMAC(server secret, session id). Not stored anywhere. */
  csrfToken(sessionId: string): string {
    return this.crypto.hmac(`csrf:${sessionId}`);
  }

  /** Issues a new cookie token for the same session. Done whenever privileges change (after the MFA check). */
  async rotate(sessionId: string, options: { mfaVerified?: boolean } = {}): Promise<string> {
    const token = this.crypto.token();
    await this.prisma.db.session.update({
      where: { id: sessionId },
      data: {
        tokenHash: this.crypto.sha256(token),
        lastSeenAt: new Date(),
        ...(options.mfaVerified === undefined ? {} : { mfaVerified: options.mfaVerified }),
      },
    });
    return token;
  }

  async revoke(sessionId: string): Promise<void> {
    await this.prisma.db.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async revokeByToken(token: string): Promise<void> {
    await this.prisma.db.session.updateMany({
      where: { tokenHash: this.crypto.sha256(token), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Signs the user out everywhere except `keepSessionId`. Returns how many sessions were ended. */
  async revokeOthers(userId: string, keepSessionId: string | null): Promise<number> {
    const res = await this.prisma.db.session.updateMany({
      where: { userId, revokedAt: null, ...(keepSessionId ? { id: { not: keepSessionId } } : {}) },
      data: { revokedAt: new Date() },
    });
    return res.count;
  }

  async listActive(userId: string) {
    return this.prisma.db.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: 'desc' },
    });
  }

  /** Ids from `ids` that are still valid. Used by the realtime gateway to drop sockets of ended sessions. */
  async stillActive(ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const now = new Date();
    const rows = await this.prisma.db.session.findMany({
      where: { id: { in: ids }, revokedAt: null, expiresAt: { gt: now } },
      select: { id: true, lastSeenAt: true },
    });
    return new Set(rows.filter((r) => now.getTime() - r.lastSeenAt.getTime() <= this.env.sessionIdleMs).map((r) => r.id));
  }
}
