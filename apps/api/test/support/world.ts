import { randomUUID } from 'node:crypto';
import type { RoleKey } from '@forma/shared';
import { PasswordService } from '../../src/auth/password.service';
import { generateTotpSecret } from '../../src/auth/totp';
import { CryptoService } from '../../src/common/crypto.service';
import { provisionTenantDefaults } from '../../src/common/tenant-defaults';
import type { TestApp } from './app';

export const TEST_PASSWORD = 'Test-Password-12345';

export interface WorldUser {
  id: string;
  email: string;
  password: string;
  role: RoleKey;
  tenantId: string | null;
  /** Base32 TOTP secret when MFA is enrolled for this user. */
  mfaSecret: string | null;
}

export interface WorldTenant {
  id: string;
  slug: string;
  name: string;
}

export interface World {
  tenantA: WorldTenant;
  tenantB: WorldTenant;
  /** Platform operator (SUPER_ADMIN), MFA enrolled. */
  admin: WorldUser;
  ownerA: WorldUser;
  developerA: WorldUser;
  supportA: WorldUser;
  packingA: WorldUser;
  deliveryA: WorldUser;
  ownerB: WorldUser;
  supportB: WorldUser;
}

const MFA_ROLES: readonly RoleKey[] = ['SUPER_ADMIN', 'BUSINESS_OWNER', 'DEVELOPER'];

export async function createTenant(t: TestApp, name: string, slug: string): Promise<WorldTenant> {
  const tenant = await t.prisma.db.tenant.create({ data: { name, slug } });
  await t.prisma.withTenant(tenant.id, (tx) => provisionTenantDefaults(tx, tenant.id));
  return { id: tenant.id, slug, name };
}

/** Creates a user directly in the database. `mfa` defaults to enrolled for roles that require it. */
export async function createUser(
  t: TestApp,
  input: { tenantId: string | null; role: RoleKey; email?: string; mfa?: boolean; name?: string },
): Promise<WorldUser> {
  const passwords = t.app.get(PasswordService);
  const crypto = t.app.get(CryptoService);
  const role = await t.prisma.db.role.findFirstOrThrow({ where: { key: input.role, tenantId: null } });
  const email = (input.email ?? `${input.role.toLowerCase()}-${Math.random().toString(36).slice(2, 8)}@test.example`).toLowerCase();
  const mfa = input.mfa ?? MFA_ROLES.includes(input.role);
  const mfaSecret = mfa ? generateTotpSecret() : null;
  // The encryption context binds the secret to the user id, so the id is chosen up front.
  const id = randomUUID();
  const user = await t.prisma.db.user.create({
    data: {
      id,
      tenantId: input.tenantId,
      roleId: role.id,
      email,
      name: input.name ?? `${input.role} test`,
      passwordHash: await passwords.hash(TEST_PASSWORD),
      mfaEnabled: mfa,
      mfaSecretEnc: mfaSecret ? crypto.encrypt(mfaSecret, `mfa:${id}`) : null,
    },
  });
  return { id: user.id, email, password: TEST_PASSWORD, role: input.role, tenantId: input.tenantId, mfaSecret };
}

/** Two businesses with staff in every role (A) and an owner and support agent (B), plus a platform admin. */
export async function createWorld(t: TestApp): Promise<World> {
  const tenantA = await createTenant(t, 'Lanka Threads', 'lanka-threads');
  const tenantB = await createTenant(t, 'Island Gadgets', 'island-gadgets');
  const mk = (tenantId: string | null, role: RoleKey, email: string) => createUser(t, { tenantId, role, email });
  return {
    tenantA,
    tenantB,
    admin: await mk(null, 'SUPER_ADMIN', 'admin@forma.test'),
    ownerA: await mk(tenantA.id, 'BUSINESS_OWNER', 'owner-a@test.example'),
    developerA: await mk(tenantA.id, 'DEVELOPER', 'developer-a@test.example'),
    supportA: await mk(tenantA.id, 'CUSTOMER_SUPPORT', 'support-a@test.example'),
    packingA: await mk(tenantA.id, 'PACKING_STAFF', 'packing-a@test.example'),
    deliveryA: await mk(tenantA.id, 'DELIVERY_STAFF', 'delivery-a@test.example'),
    ownerB: await mk(tenantB.id, 'BUSINESS_OWNER', 'owner-b@test.example'),
    supportB: await mk(tenantB.id, 'CUSTOMER_SUPPORT', 'support-b@test.example'),
  };
}
