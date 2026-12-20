import { Module } from '@nestjs/common';
import { ChannelSendError, ChannelSender } from '../channels/channels.types';

/**
 * SHELL: registered in AppModule so the app boots. The WhatsApp agent replaces this file with the real module (accounts
 * CRUD + outbound sender), which must keep providing and exporting `ChannelSender` (see channels/channels.types.ts).
 */
@Module({
  providers: [
    {
      provide: ChannelSender,
      useValue: {
        sendText: async () => {
          throw new ChannelSendError('WhatsApp is not connected', false);
        },
      } satisfies ChannelSender,
    },
  ],
  exports: [ChannelSender],
})
export class WhatsappModule {}
