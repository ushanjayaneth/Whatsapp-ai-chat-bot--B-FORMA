import { defineConfig } from 'prisma/config';

// Load the repo-root .env for local runs. In Docker / CI the variables are already in the environment,
// and values already present are never overridden.
for (const path of ['../../.env', '.env']) {
  try {
    process.loadEnvFile(path);
  } catch {
    /* file not present: fine */
  }
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx scripts/seed.ts' },
  datasource: {
    // Migrations and the seed need the table owner. The running API uses DATABASE_URL (a limited role).
    url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? 'postgresql://forma:forma@localhost:5432/forma',
  },
});
