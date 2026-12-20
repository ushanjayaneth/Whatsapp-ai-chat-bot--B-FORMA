import { afterAll, describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env';
import { PrismaService } from '../../src/prisma/prisma.service';

/** The one misconfiguration that silently switches tenant isolation off: connecting as a role that bypasses RLS. */
describe('PrismaService startup check', () => {
  const services: PrismaService[] = [];
  afterAll(async () => {
    for (const s of services) await s.onApplicationShutdown();
  });

  it('refuses to start when the connection is a superuser', async () => {
    const service = new PrismaService({ ...parseEnv(), dbSetRole: undefined });
    services.push(service);
    await expect(service.onModuleInit()).rejects.toThrow(/bypass row level security/);
    await service.onApplicationShutdown();
    services.length = 0;
  });

  it('starts when the connection is the limited application role', async () => {
    const service = new PrismaService(parseEnv());
    services.push(service);
    await expect(service.onModuleInit()).resolves.toBeUndefined();
  });
});
