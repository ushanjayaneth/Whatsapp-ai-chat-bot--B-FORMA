import { Module } from '@nestjs/common';
import { ConversationGateway, InboundMessageHandler } from '../channels/channels.types';

const notBuilt = async (): Promise<never> => {
  throw new Error('The conversations module has not been implemented yet');
};

/**
 * SHELL: registered in AppModule so the app boots. The conversations agent replaces this file with the real module,
 * which must keep providing and exporting `InboundMessageHandler` and `ConversationGateway` (see channels/channels.types.ts).
 */
@Module({
  providers: [
    { provide: InboundMessageHandler, useValue: { ingestInbound: notBuilt, applyDeliveryStatus: notBuilt } satisfies InboundMessageHandler },
    { provide: ConversationGateway, useValue: { sendText: notBuilt, requestHandover: notBuilt } satisfies ConversationGateway },
  ],
  exports: [InboundMessageHandler, ConversationGateway],
})
export class ConversationsModule {}
