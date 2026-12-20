import { ForbiddenException, SetMetadata, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Permission } from '@forma/shared';
import type { AuthContext } from './types';

export const IS_PUBLIC = 'forma:public';
export const PERMISSIONS_KEY = 'forma:permissions';
export const ALLOW_PENDING_MFA = 'forma:allow-pending-mfa';
export const ALLOW_MFA_SETUP = 'forma:allow-mfa-setup';
export const SKIP_CSRF = 'forma:skip-csrf';

/** No session required. Everything is authenticated unless marked. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** The caller needs ALL of these permissions. Authenticated routes without it are open to any signed-in user. */
export const RequirePermission = (...permissions: Permission[]) => SetMetadata(PERMISSIONS_KEY, permissions);

/** Reachable while the second factor is still outstanding (only MFA verify and logout use this). */
export const AllowPendingMfa = () => SetMetadata(ALLOW_PENDING_MFA, true);

/** Reachable by a privileged user who still has to enrol in MFA. */
export const AllowMfaSetup = () => SetMetadata(ALLOW_MFA_SETUP, true);

/** No CSRF token needed (the caller cannot have one yet, or the action is harmless). */
export const SkipCsrf = () => SetMetadata(SKIP_CSRF, true);

/** The authenticated caller. */
export const Auth = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthContext => {
  const req = ctx.switchToHttp().getRequest();
  return req.auth as AuthContext;
});

/** The caller's tenant id. Platform operators have none, so tenant routes reject them. */
export const TenantId = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  const auth = ctx.switchToHttp().getRequest().auth as AuthContext | undefined;
  if (!auth?.tenantId) throw new ForbiddenException('This action needs a business account');
  return auth.tenantId;
});
