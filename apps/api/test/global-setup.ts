import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startPgliteStack, type PgliteStack } from '../scripts/lib/pglite-stack';
import { startRedis, type RedisProcess } from './support/redis';

let stack: PgliteStack | undefined;
let redis: RedisProcess | undefined;
let dir: string | undefined;

/**
 * One in-process PostgreSQL (PGlite) and one throwaway Redis for the whole run. Their addresses go into the
 * environment, which the test workers inherit. Nothing outside this process tree is touched.
 */
export async function setup(): Promise<void> {
  stack = await startPgliteStack();
  redis = await startRedis();
  dir = mkdtempSync(join(tmpdir(), 'forma-test-'));
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: stack.url,
    DB_SET_ROLE: 'forma_app',
    DB_POOL_MAX: '1',
    REDIS_URL: redis.url,
    SESSION_SECRET: randomBytes(32).toString('hex'),
    APP_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    APP_BASE_URL: 'http://localhost:3000',
    COOKIE_SECURE: 'false',
    RATE_LIMIT_ENABLED: 'false',
    SIMULATOR_ENABLED: 'true',
    LOGIN_MAX_FAILURES: '5',
    LOGIN_LOCK_MINUTES: '15',
    STORAGE_DRIVER: 'local',
    STORAGE_LOCAL_DIR: join(dir, 'storage'),
    AI_ALLOW_PRIVATE_BASE_URLS: 'true',
    LOG_LEVEL: 'silent',
  });
}

export async function teardown(): Promise<void> {
  await stack?.stop().catch(() => undefined);
  await redis?.stop().catch(() => undefined);
  if (dir) rmSync(dir, { recursive: true, force: true });
}
