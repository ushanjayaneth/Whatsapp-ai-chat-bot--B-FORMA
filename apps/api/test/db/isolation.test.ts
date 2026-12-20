import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, resetDatabase, type TestApp } from '../support/app';
import { createTenant, type WorldTenant } from '../support/world';

/**
 * Row level security checked at the database level through the same PrismaService the application uses, connected as
 * the limited forma_app role. These are the guarantees every business module relies on.
 */
describe('database tenant isolation', () => {
  let t: TestApp;
  let a: WorldTenant;
  let b: WorldTenant;

  beforeAll(async () => {
    t = await createTestApp();
    await resetDatabase(t);
    a = await createTenant(t, 'Shop A', 'shop-a');
    b = await createTenant(t, 'Shop B', 'shop-b');
    await t.prisma.withTenant(a.id, (tx) => tx.customer.create({ data: { phone: '+94770000101', name: 'Customer of A' } }));
    await t.prisma.withTenant(b.id, (tx) => tx.customer.create({ data: { phone: '+94770000102', name: 'Customer of B' } }));
  });
  afterAll(async () => {
    await t.close();
  });

  it('runs as a role that cannot bypass row level security', async () => {
    const [row] = await t.prisma.db.$queryRaw<{ user: string; super: boolean; bypass: boolean }[]>`
      SELECT current_user::text AS "user", r.rolsuper AS super, r.rolbypassrls AS bypass FROM pg_roles r WHERE r.rolname = current_user`;
    expect(row).toEqual({ user: 'forma_app', super: false, bypass: false });
  });

  it('shows a tenant only its own rows', async () => {
    const seenByA = await t.prisma.withTenant(a.id, (tx) => tx.customer.findMany());
    const seenByB = await t.prisma.withTenant(b.id, (tx) => tx.customer.findMany());
    expect(seenByA.map((c) => c.name)).toEqual(['Customer of A']);
    expect(seenByB.map((c) => c.name)).toEqual(['Customer of B']);
  });

  it('shows nothing at all without a tenant context', async () => {
    expect(await t.prisma.db.customer.findMany()).toEqual([]);
    expect(await t.prisma.db.customer.count()).toBe(0);
  });

  it('stamps the tenant on insert so application code cannot forget it', async () => {
    const created = await t.prisma.withTenant(a.id, (tx) => tx.customer.create({ data: { phone: '+94770000103' } }));
    expect(created.tenantId).toBe(a.id);
  });

  it('refuses to write a row for another tenant', async () => {
    await expect(
      t.prisma.withTenant(a.id, (tx) => tx.customer.create({ data: { tenantId: b.id, phone: '+94770000104' } })),
    ).rejects.toThrow();
  });

  it('cannot update or delete another tenant’s rows, even by guessing their ids', async () => {
    const theirs = await t.prisma.withTenant(b.id, (tx) => tx.customer.findFirstOrThrow());
    const updated = await t.prisma.withTenant(a.id, (tx) => tx.customer.updateMany({ where: { id: theirs.id }, data: { name: 'hacked' } }));
    const deleted = await t.prisma.withTenant(a.id, (tx) => tx.customer.deleteMany({ where: { id: theirs.id } }));
    expect(updated.count).toBe(0);
    expect(deleted.count).toBe(0);
    expect((await t.prisma.withTenant(b.id, (tx) => tx.customer.findUniqueOrThrow({ where: { id: theirs.id } }))).name).toBe('Customer of B');
  });

  it('does not leak the tenant context to the next transaction on the same connection', async () => {
    await t.prisma.withTenant(a.id, (tx) => tx.customer.findMany());
    expect(await t.prisma.db.customer.findMany()).toEqual([]);
  });

  it('rejects a malformed tenant id before touching the database', () => {
    expect(() => t.prisma.withTenant("x'; DROP TABLE customers; --", async () => 1)).toThrow();
  });

  it('applies the same rules to tenant tables that hold secrets', async () => {
    await t.prisma.withTenant(a.id, (tx) =>
      tx.whatsappAccount.create({ data: { name: 'Main', phoneNumberId: '100000000000001', credentialsEnc: 'ciphertext' } }),
    );
    expect(await t.prisma.withTenant(b.id, (tx) => tx.whatsappAccount.count())).toBe(0);
    expect(await t.prisma.db.whatsappAccount.count()).toBe(0);
    expect(await t.prisma.withTenant(a.id, (tx) => tx.whatsappAccount.count())).toBe(1);
  });

  it('keeps one default WhatsApp account per business and one conversation per customer and number', async () => {
    await t.prisma.withTenant(a.id, async (tx) => {
      await tx.whatsappAccount.updateMany({ data: { isDefault: true } });
    });
    await expect(
      t.prisma.withTenant(a.id, (tx) => tx.whatsappAccount.create({ data: { name: 'Second', phoneNumberId: '100000000000002', isDefault: true } })),
    ).rejects.toThrow();
    await expect(
      t.prisma.withTenant(a.id, (tx) => tx.whatsappAccount.create({ data: { name: 'Main', phoneNumberId: '100000000000003' } })),
    ).rejects.toThrow();
  });

  it('allows one conversation per customer per channel without an account, and one per account', async () => {
    const customer = await t.prisma.withTenant(a.id, (tx) => tx.customer.findFirstOrThrow());
    const account = await t.prisma.withTenant(a.id, (tx) => tx.whatsappAccount.findFirstOrThrow());
    await t.prisma.withTenant(a.id, (tx) => tx.conversation.create({ data: { customerId: customer.id, channel: 'SIMULATED' } }));
    await expect(
      t.prisma.withTenant(a.id, (tx) => tx.conversation.create({ data: { customerId: customer.id, channel: 'SIMULATED' } })),
    ).rejects.toThrow();
    await t.prisma.withTenant(a.id, (tx) =>
      tx.conversation.create({ data: { customerId: customer.id, channel: 'WHATSAPP', whatsappAccountId: account.id } }),
    );
    await expect(
      t.prisma.withTenant(a.id, (tx) =>
        tx.conversation.create({ data: { customerId: customer.id, channel: 'WHATSAPP', whatsappAccountId: account.id } }),
      ),
    ).rejects.toThrow();
  });

  describe('append-only and reference tables', () => {
    it('lets the application add audit rows but never change or remove them', async () => {
      const row = await t.prisma.db.auditLog.create({ data: { tenantId: a.id, action: 'test.event', actorType: 'SYSTEM' } });
      await expect(t.prisma.db.auditLog.update({ where: { id: row.id }, data: { action: 'tampered' } })).rejects.toThrow();
      await expect(t.prisma.db.auditLog.delete({ where: { id: row.id } })).rejects.toThrow();
      expect((await t.prisma.db.auditLog.findUniqueOrThrow({ where: { id: row.id } })).action).toBe('test.event');
    });

    it('does not let the application edit roles and permissions', async () => {
      await expect(t.prisma.db.permission.create({ data: { key: 'evil:everything' } })).rejects.toThrow();
      await expect(t.prisma.db.rolePermission.deleteMany()).rejects.toThrow();
    });
  });
});
