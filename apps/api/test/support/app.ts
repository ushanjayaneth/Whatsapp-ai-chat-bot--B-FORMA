import type { Server } from 'node:http';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/bootstrap';
import { ENV, parseEnv, type Env } from '../../src/config/env';
import { PrismaService } from '../../src/prisma/prisma.service';
import { RedisService } from '../../src/redis/redis.service';
import { seedReference } from '../../scripts/seed/reference';
import { ProbeModule } from './probe.module';

export interface TestApp {
  app: NestExpressApplication;
  server: Server;
  env: Env;
  prisma: PrismaService;
  redis: RedisService;
  /** Port when created with `listen: true` (needed for Socket.IO and for mock servers calling back). */
  port: number | null;
  close(): Promise<void>;
}

export interface CreateTestAppOptions {
  /** Replace parts of the parsed environment, e.g. `{ rateLimit: { enabled: true, apiPerMin: 5, loginPer15Min: 3 } }`. */
  env?: Partial<Env>;
  /** Replace providers with fakes: `(b) => b.overrideProvider(ChannelSender).useValue(fake)`. */
  override?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
  /** Listen on a real port (Socket.IO tests, mock providers). */
  listen?: boolean;
}

/**
 * The real application: same modules, same middleware, same guards (`configureApp`), against the in-process database
 * and Redis started by global-setup.
 */
export async function createTestApp(options: CreateTestAppOptions = {}): Promise<TestApp> {
  let builder = Test.createTestingModule({ imports: [AppModule, ProbeModule] });
  if (options.env) {
    const patch = options.env;
    builder = builder.overrideProvider(ENV).useFactory({ factory: () => ({ ...parseEnv(), ...patch }) });
  }
  if (options.override) builder = options.override(builder);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true, logger: false });
  const env = moduleRef.get<Env>(ENV);
  configureApp(app, env);
  await app.init();
  let port: number | null = null;
  if (options.listen) {
    await app.listen(0, '127.0.0.1');
    port = (app.getHttpServer().address() as { port: number }).port;
  }
  return {
    app,
    server: app.getHttpServer() as Server,
    env,
    prisma: app.get(PrismaService),
    redis: app.get(RedisService),
    port,
    close: () => app.close(),
  };
}

/**
 * Empties every table except `permissions` and re-creates the system roles, so each test file starts from a known
 * state. Needs owner rights, which the single test connection has before it drops to forma_app.
 */
export async function resetDatabase(t: TestApp): Promise<void> {
  const client = await t.prisma.pool.connect();
  try {
    await client.query('RESET ROLE');
    const { rows } = await client.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('permissions', '_forma_migrations', '_prisma_migrations')`,
    );
    await client.query(`TRUNCATE TABLE ${rows.map((r) => `"${r.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
    await seedReference((sql, params) => client.query(sql, params as unknown[]));
  } finally {
    await client.query(`SET ROLE "${t.env.dbSetRole ?? 'forma_app'}"`).catch(() => undefined);
    client.release();
  }
  await t.redis.client.flushall();
}
