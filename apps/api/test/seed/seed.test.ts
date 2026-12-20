import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PERMISSIONS, ROLE_KEYS } from '@forma/shared';
import { runDemoSeed, runReferenceSeed } from '../../scripts/seed/index';
import { DEMO_ADMIN_EMAIL } from '../../scripts/seed/tenants';

const quiet = () => undefined;

describe('seed', () => {
  let db: Client;

  beforeAll(async () => {
    db = new Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    await db.query(`TRUNCATE TABLE ${(await db.query(`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename NOT IN ('permissions','_forma_migrations')`)).rows.map((r) => `"${r.tablename}"`).join(',')} RESTART IDENTITY CASCADE`);
    await db.end();
  });
  afterAll(async () => {
    await db.end().catch(() => undefined);
  });

  const count = async (sql: string): Promise<number> => {
    const c = new Client({ connectionString: process.env.DATABASE_URL });
    await c.connect();
    try {
      return Number((await c.query(sql)).rows[0].n);
    } finally {
      await c.end();
    }
  };

  it('installs permissions and system roles from the shared definitions, repeatably', async () => {
    await runReferenceSeed(process.env.DATABASE_URL!, quiet);
    await runReferenceSeed(process.env.DATABASE_URL!, quiet);
    expect(await count('select count(*)::int n from permissions')).toBe(Object.keys(PERMISSIONS).length);
    expect(await count('select count(*)::int n from roles where tenant_id is null')).toBe(ROLE_KEYS.length);
  });

  it('creates the demo businesses with staff and a simulated AI connection, and can run twice', async () => {
    await runDemoSeed(process.env.DATABASE_URL!, quiet);
    const before = await count('select count(*)::int n from users');
    await runDemoSeed(process.env.DATABASE_URL!, quiet);
    expect(await count('select count(*)::int n from users')).toBe(before);
    expect(await count('select count(*)::int n from tenants')).toBe(2);
    expect(await count(`select count(*)::int n from users where email = '${DEMO_ADMIN_EMAIL}' and tenant_id is null`)).toBe(1);
    expect(await count(`select count(*)::int n from ai_providers where provider = 'MOCK'`)).toBe(2);
    expect(await count(`select count(*)::int n from ai_module_assignments where module = 'SALES_AGENT'`)).toBe(2);
    // Demo passwords are hashed, never stored as typed.
    expect(await count(`select count(*)::int n from users where password_hash like '$argon2id$%'`)).toBe(before);
  });

  it('refuses to create demo data in production', async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await expect(runDemoSeed(process.env.DATABASE_URL!, quiet)).rejects.toThrow(/Refusing/);
    } finally {
      process.env.NODE_ENV = previous;
    }
  });
});
