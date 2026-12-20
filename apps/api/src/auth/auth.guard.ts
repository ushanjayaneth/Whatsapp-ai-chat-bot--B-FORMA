import { CanActivate, ExecutionContext, ForbiddenException, HttpException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { MFA_REQUIRED_ROLES } from '@forma/shared';
import { CryptoService } from '../common/crypto.service';
import {
  ALLOW_MFA_SETUP,
  ALLOW_PENDING_MFA,
  IS_PUBLIC,
  PERMISSIONS_KEY,
  SKIP_CSRF,
} from '../common/decorators';
import type { AuthContext } from '../common/types';
import { ENV, type Env } from '../config/env';
import { SESSION_COOKIE, SessionService } from './session.service';
import type { Permission } from '@forma/shared';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
export const CSRF_HEADER = 'x-csrf-token';

/**
 * Global guard. Every route needs a valid server-side session unless it is marked @Public().
 * In order it checks: session → business account active → second factor done → MFA enrolment (privileged roles) →
 * CSRF token on unsafe methods → the permissions the route declares with @RequirePermission().
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
    private readonly crypto: CryptoService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const token = (req.cookies as Record<string, unknown> | undefined)?.[SESSION_COOKIE];
    if (typeof token !== 'string' || token.length === 0) throw new UnauthorizedException('Please sign in');

    const session = await this.sessions.resolve(token);
    if (!session) {
      res.clearCookie(SESSION_COOKIE, { path: '/' });
      throw new UnauthorizedException('Your session has ended. Please sign in again.');
    }
    if (session.tenantStatus === 'SUSPENDED') {
      throw new ForbiddenException({ statusCode: 403, error: 'tenant_suspended', message: 'This business account is suspended. Please contact FORMA support.' });
    }

    const auth: AuthContext = {
      userId: session.userId,
      tenantId: session.tenantId,
      role: session.role,
      permissions: new Set<Permission>(session.permissions),
      sessionId: session.sessionId,
      mfaVerified: session.mfaVerified,
      mfaSetupRequired: MFA_REQUIRED_ROLES.includes(session.role) && !session.user.mfaEnabled,
      user: { name: session.user.name, email: session.user.email, locale: session.user.locale },
      ip: req.ip ?? null,
      userAgent: req.get('user-agent') ?? null,
      requestId: req.requestId,
    };
    req.auth = auth;

    if (!auth.mfaVerified) {
      // Password accepted, second factor outstanding: only the verify and logout endpoints are reachable.
      if (this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_MFA, targets)) return true;
      throw new HttpException({ statusCode: 401, error: 'mfa_required', message: 'Enter your verification code to continue' }, 401);
    }

    if (auth.mfaSetupRequired && !this.reflector.getAllAndOverride<boolean>(ALLOW_MFA_SETUP, targets)) {
      throw new ForbiddenException({ statusCode: 403, error: 'mfa_setup_required', message: 'Set up two-step verification to continue' });
    }

    if (UNSAFE_METHODS.has(req.method) && !this.reflector.getAllAndOverride<boolean>(SKIP_CSRF, targets)) {
      const header = req.get(CSRF_HEADER);
      if (!header || !this.crypto.safeEqual(header, this.sessions.csrfToken(auth.sessionId))) {
        throw new ForbiddenException({ statusCode: 403, error: 'csrf_failed', message: 'Your page is out of date. Refresh and try again.' });
      }
    }

    const required = this.reflector.getAllAndOverride<Permission[] | undefined>(PERMISSIONS_KEY, targets);
    if (required && required.length > 0 && !required.every((p) => auth.permissions.has(p))) {
      throw new ForbiddenException({ statusCode: 403, error: 'forbidden', message: 'You do not have permission to do that' });
    }
    return true;
  }
}
