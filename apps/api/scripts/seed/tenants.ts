import { PasswordService } from '../../src/auth/password.service';
import { provisionTenantDefaults } from '../../src/common/tenant-defaults';
import type { RoleKey } from '@forma/shared';
import type { SeedContext, SeedTenant, SeedUser } from './context';

/** Demo accounts only. The seed refuses to run in production. Owners and developers must enrol MFA at first sign-in. */
export const DEMO_PASSWORD = 'Forma-Demo-2026!';
export const DEMO_ADMIN_EMAIL = 'admin@forma.demo';

interface DemoTenant {
  name: string;
  slug: string;
  domain: string;
  staff: Array<{ role: RoleKey; key: string; name: string }>;
}

const DEMO_TENANTS: DemoTenant[] = [
  {
    name: 'Lanka Threads',
    slug: 'lanka-threads',
    domain: 'lankathreads.demo',
    staff: [
      { role: 'BUSINESS_OWNER', key: 'owner', name: 'Nimali Perera' },
      { role: 'DEVELOPER', key: 'developer', name: 'Dev Tharindu' },
      { role: 'CUSTOMER_SUPPORT', key: 'support', name: 'Kasun Fernando' },
      { role: 'PACKING_STAFF', key: 'packing', name: 'Sanduni Silva' },
      { role: 'DELIVERY_STAFF', key: 'delivery', name: 'Ruwan Jayasinghe' },
    ],
  },
  {
    name: 'Island Gadgets',
    slug: 'island-gadgets',
    domain: 'islandgadgets.demo',
    staff: [
      { role: 'BUSINESS_OWNER', key: 'owner', name: 'Hasitha Wickramasinghe' },
      { role: 'CUSTOMER_SUPPORT', key: 'support', name: 'Dilani Rathnayake' },
      { role: 'PACKING_STAFF', key: 'packing', name: 'Chaminda Bandara' },
    ],
  },
];

async function upsertUser(
  ctx: SeedContext,
  hash: string,
  input: { email: string; name: string; role: RoleKey; tenantId: string | null },
): Promise<SeedUser> {
  const role = await ctx.prisma.role.findFirstOrThrow({ where: { key: input.role, tenantId: null } });
  const user = await ctx.prisma.user.upsert({
    where: { email: input.email },
    update: { name: input.name, roleId: role.id, tenantId: input.tenantId },
    create: { email: input.email, name: input.name, roleId: role.id, tenantId: input.tenantId, passwordHash: hash },
  });
  return { id: user.id, email: user.email, name: user.name, role: input.role };
}

/** Platform admin, two demo businesses and their staff. Fills `ctx.tenants`. */
export async function seedTenants(ctx: SeedContext): Promise<void> {
  const hash = await new PasswordService().hash(DEMO_PASSWORD);
  await upsertUser(ctx, hash, { email: DEMO_ADMIN_EMAIL, name: 'FORMA Platform Admin', role: 'SUPER_ADMIN', tenantId: null });

  for (const demo of DEMO_TENANTS) {
    const tenant = await ctx.prisma.tenant.upsert({ where: { slug: demo.slug }, update: {}, create: { name: demo.name, slug: demo.slug } });
    await ctx.inTenant(tenant.id, (tx) => provisionTenantDefaults(tx, tenant.id));
    const entry: SeedTenant = { id: tenant.id, slug: tenant.slug, name: tenant.name, users: {} };
    for (const staff of demo.staff) {
      entry.users[staff.role] = await upsertUser(ctx, hash, {
        email: `${staff.key}@${demo.domain}`,
        name: staff.name,
        role: staff.role,
        tenantId: tenant.id,
      });
    }
    ctx.tenants.push(entry);
    ctx.log(`tenant ${demo.slug}: ${demo.staff.length} staff`);
  }
}
