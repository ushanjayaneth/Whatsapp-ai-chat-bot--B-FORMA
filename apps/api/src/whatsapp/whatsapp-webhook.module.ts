import { Module } from '@nestjs/common';

/** SHELL: registered in AppModule so the app boots. The WhatsApp agent replaces this file with the webhook module. */
@Module({})
export class WhatsappWebhookModule {}
