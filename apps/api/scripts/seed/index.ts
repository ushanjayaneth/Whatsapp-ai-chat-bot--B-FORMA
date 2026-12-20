import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';
import { createSeedContext, type SeedStep } from './context';
import { seedReference } from './reference';
import { DEMO_ADMIN_EMAIL, DEMO_PASSWORD, seedTenants } from './tenants';

const AREAS_DIR = join(__dirname, 'areas');

/** Roles and permissions only: needed by every deployment, safe in production, safe to repeat. */
export async function runReferenceSeed(connectionString: string, log: (m: string) => void = console.log): Promise<void> {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    await seedReference((sql, params) => client.query(sql, params as unknown[]));
    log('reference data: permissions, system roles and role permissions are up to date');
  } finally {
    await client.end();
  }
}

/** Reference data plus two demo businesses with staff, catalogue, customers and conversations. Never in production. */
export async function runDemoSeed(connectionString: string, log: (m: string) => void = console.log): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to create demo data when NODE_ENV=production. Use `pnpm db:seed:reference` to install roles and permissions only.');
  }
  await runReferenceSeed(connectionString, log);
  const ctx = createSeedContext(connectionString, log);
  try {
    await seedTenants(ctx);
    const files = existsSync(AREAS_DIR) ? readdirSync(AREAS_DIR).filter((f) => /^\d+-.+\.(ts|js)$/.test(f)).sort() : [];
    for (const file of files) {
      const mod = (await import(join(AREAS_DIR, file))) as { seed?: SeedStep };
      if (!mod.seed) throw new Error(`${file} must export "seed"`);
      log(`seeding ${mod.seed.name}`);
      await mod.seed.run(ctx);
    }
  } finally {
    await ctx.close();
  }
  log('');
  log(`Demo sign-in (development only): ${DEMO_ADMIN_EMAIL} and owner@lankathreads.demo, owner@islandgadgets.demo, support@lankathreads.demo …`);
  log(`Password for every demo account: ${DEMO_PASSWORD}`);
  log('Owners, developers and the platform admin must set up an authenticator app at first sign-in.');
}
