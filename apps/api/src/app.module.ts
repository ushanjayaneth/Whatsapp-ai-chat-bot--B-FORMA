import { Module } from '@nestjs/common';
import { AiModule } from './ai/ai.module';
import { AuditLogsModule } from './audit-logs/audit-logs.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CommonModule } from './common/common.module';
import { ConversationsModule } from './conversations/conversations.module';
import { CustomersModule } from './customers/customers.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { HealthModule } from './health/health.module';
import { InventoryModule } from './inventory/inventory.module';
import { PlatformModule } from './platform/platform.module';
import { PrismaModule } from './prisma/prisma.module';
import { ProductsModule } from './products/products.module';
import { RealtimeModule } from './realtime/realtime.module';
import { RedisModule } from './redis/redis.module';
import { SettingsModule } from './settings/settings.module';
import { StaffModule } from './staff/staff.module';
import { StorageModule } from './storage/storage.module';
import { WhatsappWebhookModule } from './whatsapp/whatsapp-webhook.module';
import { WhatsappModule } from './whatsapp/whatsapp.module';

@Module({
  imports: [
    // Infrastructure (global)
    CommonModule,
    PrismaModule,
    RedisModule,
    AuditModule,
    AuthModule,
    RealtimeModule,
    HealthModule,
    // Domains
    StorageModule,
    ProductsModule,
    InventoryModule,
    CustomersModule,
    DashboardModule,
    StaffModule,
    PlatformModule,
    AuditLogsModule,
    SettingsModule,
    AiModule,
    WhatsappModule,
    ConversationsModule,
    WhatsappWebhookModule,
  ],
})
export class AppModule {}
