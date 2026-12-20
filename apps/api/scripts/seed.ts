import './seed-env';
import { runDemoSeed, runReferenceSeed } from './seed/index';

async function main(): Promise<void> {
  const url = process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error('Set MIGRATE_DATABASE_URL (or DATABASE_URL) to the owner connection string');
  if (process.argv.includes('--reference-only')) await runReferenceSeed(url);
  else await runDemoSeed(url);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
