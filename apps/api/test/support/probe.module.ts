import { Body, Controller, Get, HttpCode, Module, Post } from '@nestjs/common';
import { Auth, RequirePermission, TenantId } from '../../src/common/decorators';
import type { AuthContext } from '../../src/common/types';
import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * Test-only routes that exercise the platform pieces (permissions, tenant context, row level security) through the real
 * HTTP pipeline, independent of any business module. Registered by `createTestApp`; never part of the application.
 */
@Controller('probe')
class ProbeController {
  constructor(private readonly prisma: PrismaService) {}

  @RequirePermission('products:read')
  @Get('products-read')
  read() {
    return { ok: true };
  }

  @RequirePermission('inventory:adjust')
  @HttpCode(200)
  @Post('inventory-adjust')
  adjust() {
    return { ok: true };
  }

  @Get('whoami')
  whoami(@Auth() auth: AuthContext) {
    return { userId: auth.userId, tenantId: auth.tenantId, role: auth.role };
  }

  @Post('customers')
  async create(@TenantId() tenantId: string, @Body() body: { phone: string }) {
    return this.prisma.withTenant(tenantId, (tx) => tx.customer.create({ data: { phone: body.phone }, select: { id: true, tenantId: true, phone: true } }));
  }

  @Get('customers')
  async list(@TenantId() tenantId: string) {
    return this.prisma.withTenant(tenantId, (tx) => tx.customer.findMany({ select: { id: true, tenantId: true, phone: true } }));
  }

  /** Reads without a tenant context: row level security must return nothing. */
  @Get('customers-unscoped')
  async unscoped() {
    return this.prisma.db.customer.findMany({ select: { id: true } });
  }
}

@Module({ controllers: [ProbeController] })
export class ProbeModule {}
