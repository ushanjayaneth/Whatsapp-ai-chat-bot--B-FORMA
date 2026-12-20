import { Inject, Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client, Pool } from 'pg';
import { ENV, type Env } from '../config/env';
import { Prisma, PrismaClient } from '../generated/prisma/client';

/** The client inside a transaction. Pass it down instead of reaching for `PrismaService` again. */
export type Tx = Prisma.TransactionClient;
export { Prisma };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A pg Client that runs `SET ROLE <role>` right after connecting, before the pool hands it out. Only used when
 * DB_SET_ROLE is configured (the single-user PGlite stack used by tests and the Docker-free dev stack).
 */
function clientWithRole(role: string): typeof Client {
  const statement = `SET ROLE "${role}"`;
  class RoleClient extends Client {
    // pg-pool connects with a callback, other callers use the promise form; support both.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    override connect(callback?: (...args: any[]) => void): any {
      if (callback) {
        super.connect((err: Error | null) => {
          if (err) return callback(err);
          this.query(statement).then(
            () => callback(),
            (e: Error) => callback(e),
          );
        });
        return undefined;
      }
      return super.connect().then(() => this.query(statement)).then(() => undefined);
    }
  }
  return RoleClient;
}

export interface TenantTxOptions {
  /** Milliseconds before the transaction is rolled back. Default 20 s. */
  timeoutMs?: number;
}

/**
 * Database access.
 *
 * Tenant isolation is enforced by PostgreSQL row level security, not by remembering a `where tenantId` in every query.
 * `withTenant` opens a transaction and sets `app.tenant_id` for it; every tenant-owned table only shows and accepts
 * rows of that tenant, and `tenant_id` is filled in by a column default. Forgetting the tenant context returns
 * nothing and writes nothing, rather than leaking.
 *
 * Rules for code that uses this service:
 *  - Inside `withTenant(…, async (tx) => …)` use ONLY `tx`. The connection is held by the transaction, so calling
 *    `this.prisma.db` there waits for a second connection (and deadlocks when the pool has one connection).
 *  - `db` has no tenant context. It is for the tables with a "loose" policy (users, sessions, audit_logs,
 *    webhook_events), `tenants` and the reference tables (roles, permissions, role_permissions). On any other table it
 *    simply sees no rows.
 */
@Injectable()
export class PrismaService implements OnModuleInit, OnApplicationShutdown {
  private readonly log = new Logger('Prisma');
  readonly pool: Pool;
  readonly db: PrismaClient;

  constructor(@Inject(ENV) env: Env) {
    this.pool = new Pool({
      connectionString: env.databaseUrl,
      max: env.dbPoolMax,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ...(env.dbSetRole ? { Client: clientWithRole(env.dbSetRole) } : {}),
    });
    this.pool.on('error', (err) => this.log.error(`Idle database connection failed: ${err.message}`));
    this.db = new PrismaClient({ adapter: new PrismaPg(this.pool) });
  }

  /**
   * Refuses to start when the connection could bypass row level security (a superuser or BYPASSRLS role). That is
   * the one misconfiguration that silently disables tenant isolation.
   */
  async onModuleInit(): Promise<void> {
    const rows = await this.db.$queryRaw<Array<{ role: string; bypass: boolean }>>`
      SELECT current_user::text AS role, (r.rolsuper OR r.rolbypassrls) AS bypass
      FROM pg_roles r WHERE r.rolname = current_user`;
    const row = rows[0];
    if (!row || row.bypass) {
      throw new Error(
        `The database role "${row?.role ?? 'unknown'}" can bypass row level security, which would switch off tenant isolation. ` +
          'Connect as the limited forma_app role (see docs/deployment.md).',
      );
    }
  }

  /** Runs `fn` in one transaction in which row level security is scoped to `tenantId`. */
  withTenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>, options: TenantTxOptions = {}): Promise<T> {
    if (!UUID.test(tenantId)) throw new Error('withTenant needs a tenant id');
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
        return fn(tx);
      },
      { maxWait: 10_000, timeout: options.timeoutMs ?? 20_000 },
    );
  }

  async ping(): Promise<boolean> {
    try {
      await this.db.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.db.$disconnect().catch(() => undefined);
    await this.pool.end().catch(() => undefined);
  }
}
