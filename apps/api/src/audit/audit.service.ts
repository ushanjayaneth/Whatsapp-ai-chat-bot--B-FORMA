import { Injectable } from '@nestjs/common';
import type { AuthContext } from '../common/types';
import { PrismaService, type Prisma, type Tx } from '../prisma/prisma.service';

export interface AuditActor {
  userId?: string | null;
  tenantId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  /** Defaults to USER when a userId is given, otherwise SYSTEM. */
  type?: 'USER' | 'SYSTEM' | 'AI' | 'WEBHOOK';
}

export interface AuditEntry {
  /** Dotted verb, e.g. `product.update`, `auth.login.failed`. */
  action: string;
  entityType?: string;
  entityId?: string;
  /** What changed. Secrets are stripped automatically, but do not put them here in the first place. */
  metadata?: Record<string, unknown>;
}

const SECRET_KEY = /pass(word)?|secret|token|api[-_]?key|credential|authorization|cookie|otp|recovery/i;
const MAX_STRING = 500;
const MAX_DEPTH = 5;

/** Removes anything that looks like a secret and caps string length, so audit rows stay safe and small. */
export function sanitizeAuditMetadata(value: unknown, depth = 0): Prisma.InputJsonValue | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (depth >= MAX_DEPTH) return '[truncated]';
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => sanitizeAuditMetadata(v, depth + 1) ?? null) as Prisma.InputJsonArray;
  if (typeof value === 'object') {
    const out: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [key, v] of Object.entries(value as Record<string, unknown>).slice(0, 50)) {
      out[key] = SECRET_KEY.test(key) ? '[redacted]' : sanitizeAuditMetadata(v, depth + 1);
    }
    return out as Prisma.InputJsonObject;
  }
  return String(value);
}

/**
 * Append-only audit trail (the application role cannot update or delete these rows).
 * Prefer `record(tx, …)` so the audit row commits or rolls back together with the change it describes.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(tx: Tx, actor: AuditActor, entry: AuditEntry): Promise<void> {
    await tx.auditLog.create({ data: this.row(actor, entry) });
  }

  /** For events that have no surrounding transaction, such as a failed login. Never throws: auditing must not break the request. */
  async recordStandalone(actor: AuditActor, entry: AuditEntry): Promise<void> {
    try {
      await this.prisma.db.auditLog.create({ data: this.row(actor, entry) });
    } catch {
      // The failure is already visible to operators through database and request logs.
    }
  }

  private row(actor: AuditActor, entry: AuditEntry): Prisma.AuditLogUncheckedCreateInput {
    const metadata = sanitizeAuditMetadata(entry.metadata);
    return {
      tenantId: actor.tenantId ?? null,
      actorType: actor.type ?? (actor.userId ? 'USER' : 'SYSTEM'),
      actorUserId: actor.userId ?? null,
      action: entry.action,
      entityType: entry.entityType ?? null,
      entityId: entry.entityId ?? null,
      ...(metadata === null ? {} : { metadata }),
      ip: actor.ip ?? null,
      userAgent: actor.userAgent?.slice(0, 300) ?? null,
      requestId: actor.requestId ?? null,
    };
  }
}

/** The audit actor for the signed-in caller of a request. */
export function actorOf(auth: AuthContext): AuditActor {
  return { userId: auth.userId, tenantId: auth.tenantId, ip: auth.ip, userAgent: auth.userAgent, requestId: auth.requestId };
}
