import { PrismaPg } from '@prisma/adapter-pg';
import type { RoleKey } from '@forma/shared';
import { Prisma, PrismaClient } from '../../src/generated/prisma/client';

export type SeedTx = Prisma.TransactionClient;

export interface SeedUser {
  id: string;
  email: string;
  name: string;
  role: RoleKey;
}

export interface SeedTenant {
  id: string;
  slug: string;
  name: string;
  /** Demo staff by role (BUSINESS_OWNER, DEVELOPER, CUSTOMER_SUPPORT, PACKING_STAFF, DELIVERY_STAFF). */
  users: Partial<Record<RoleKey, SeedUser>>;
}

export interface SeedContext {
  /**
   * Connected as the table owner (MIGRATE_DATABASE_URL). With a normal PostgreSQL owner role, row level security still
   * applies (FORCE); with a superuser (the single user of the in-process test database) it does NOT. So every query on a
   * tenant table must name `tenantId` explicitly in `where` and `data`, never rely on RLS to narrow a lookup.
   */
  prisma: PrismaClient;
  /** Runs `fn` in a transaction scoped to one tenant, exactly like the API does. Use it for every tenant table. */
  inTenant<T>(tenantId: string, fn: (tx: SeedTx) => Promise<T>): Promise<T>;
  /** Filled by the tenants step, which always runs first. */
  tenants: SeedTenant[];
  log(message: string): void;
}

/**
 * One piece of demo data. Files in `scripts/seed/areas/` named `NN-name.ts` export `seed: SeedStep` and run in name
 * order after the tenants exist. Steps must be safe to run twice (look rows up before creating them).
 */
export interface SeedStep {
  name: string;
  run(ctx: SeedContext): Promise<void>;
}

export function createSeedContext(connectionString: string, log: (m: string) => void = console.log): SeedContext & { close(): Promise<void> } {
  const pool = new PrismaPg({ connectionString, max: 1 });
  const prisma = new PrismaClient({ adapter: pool });
  return {
    prisma,
    tenants: [],
    log,
    inTenant: (tenantId, fn) =>
      prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`;
          return fn(tx);
        },
        { timeout: 60_000, maxWait: 10_000 },
      ),
    close: () => prisma.$disconnect(),
  };
}
