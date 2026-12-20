import { Module } from '@nestjs/common';
import { AiReplyScheduler } from '../channels/channels.types';

/**
 * SHELL: registered in AppModule so the app boots. The AI agent replaces this file with the real module, which must
 * keep providing and exporting `AiReplyScheduler` (see channels/channels.types.ts).
 */
@Module({
  providers: [{ provide: AiReplyScheduler, useValue: { onCustomerMessage: async () => undefined } satisfies AiReplyScheduler }],
  exports: [AiReplyScheduler],
})
export class AiModule {}
