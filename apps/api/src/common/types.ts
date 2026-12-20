import type { Locale, Permission, RoleKey } from '@forma/shared';

/** Who is making the current request. Built by AuthGuard from the server-side session. */
export interface AuthContext {
  userId: string;
  /** null only for platform operators (SUPER_ADMIN). */
  tenantId: string | null;
  role: RoleKey;
  permissions: ReadonlySet<Permission>;
  sessionId: string;
  /** False while the password was accepted but the second factor is still outstanding. */
  mfaVerified: boolean;
  /** Privileged role that has not enrolled in MFA yet. */
  mfaSetupRequired: boolean;
  user: { name: string; email: string; locale: Locale };
  ip: string | null;
  userAgent: string | null;
  requestId: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
      requestId: string;
    }
  }
}
