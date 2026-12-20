import { PERMISSIONS, ROLE_KEYS, ROLE_LABELS, ROLE_PERMISSIONS } from '@forma/shared';

/** Anything that can run a parameterised statement: pg.Client, pg.PoolClient, PGlite. */
export type SqlRunner = (sql: string, params?: unknown[]) => Promise<unknown>;

/**
 * Permissions, system roles and the permissions of each role, taken from `@forma/shared` (the same table the web app
 * uses to decide what to show). Safe to run on every deploy and in production: it only adds or corrects reference rows.
 * Written as plain SQL so the test harness and the seed script share it without a Prisma client.
 */
export async function seedReference(run: SqlRunner): Promise<void> {
  for (const [key, description] of Object.entries(PERMISSIONS)) {
    await run(
      `INSERT INTO permissions (id, key, description) VALUES (gen_random_uuid(), $1, $2)
       ON CONFLICT (key) DO UPDATE SET description = EXCLUDED.description`,
      [key, description],
    );
  }
  for (const key of ROLE_KEYS) {
    await run(
      `INSERT INTO roles (id, tenant_id, key, name, is_system)
       SELECT gen_random_uuid(), NULL, $1::text, $2::text, true
       WHERE NOT EXISTS (SELECT 1 FROM roles WHERE tenant_id IS NULL AND key = $1::text)`,
      [key, ROLE_LABELS[key]],
    );
    const wanted = [...ROLE_PERMISSIONS[key]];
    await run(
      `INSERT INTO role_permissions (role_id, permission_id)
       SELECT r.id, p.id FROM roles r JOIN permissions p ON p.key = ANY($2::text[])
       WHERE r.tenant_id IS NULL AND r.key = $1::text
       ON CONFLICT DO NOTHING`,
      [key, wanted],
    );
    await run(
      `DELETE FROM role_permissions rp USING roles r, permissions p
       WHERE rp.role_id = r.id AND rp.permission_id = p.id
         AND r.tenant_id IS NULL AND r.key = $1::text AND NOT (p.key = ANY($2::text[]))`,
      [key, wanted],
    );
  }
}
