import './seed-env';
import { resolve } from 'node:path';
import { startPgliteStack } from './lib/pglite-stack';
import { runDemoSeed } from './seed/index';

/**
 * Docker-free development database: PostgreSQL running inside this process (PGlite), with data kept in `.data/pglite`.
 * Start it in one terminal, run the API in another. Needs a Redis on REDIS_URL (e.g. `redis-server`).
 *
 *   pnpm stack:pglite            start (keeps data)
 *   pnpm stack:pglite --seed     also install demo data
 *   pnpm stack:pglite --fresh    forget previous data first
 *
 * It serves one connection at a time, so the API must run with DB_POOL_MAX=1 and DB_SET_ROLE=forma_app (printed below).
 * For anything beyond local development use real PostgreSQL (docker compose).
 */
async function main(): Promise<void> {
  const dataDir = resolve(__dirname, '../../../.data/pglite');
  const fs = await import('node:fs');
  if (process.argv.includes('--fresh')) fs.rmSync(dataDir, { recursive: true, force: true });
  // PGlite creates the data directory itself but not its parents, which do not exist on a fresh checkout.
  fs.mkdirSync(resolve(dataDir, '..'), { recursive: true });
  const port = Number(process.env.PGLITE_PORT ?? 5433);
  const stack = await startPgliteStack({ port, dataDir });
  if (process.argv.includes('--seed')) {
    // The seed needs the single connection: it finishes before the API is started.
    await runDemoSeed(stack.url);
  }
  console.log('');
  console.log('PGlite (PostgreSQL in-process) is running. Use these API settings:');
  console.log(`  DATABASE_URL=${stack.url}`);
  console.log('  DB_SET_ROLE=forma_app');
  console.log('  DB_POOL_MAX=1');
  console.log('Press Ctrl+C to stop.');
  const stop = async () => {
    await stack.stop();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
