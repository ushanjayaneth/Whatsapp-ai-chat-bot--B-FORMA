import type { ConversationListItemDto, MessageDto } from './dto';

/** Events pushed to the browser over Socket.IO (namespace `/realtime`, one room per tenant). */
export type RealtimeEvent =
  | { type: 'message.created'; conversationId: string; message: MessageDto }
  /** A message changed (delivery status from WhatsApp: sent, delivered, read, failed). */
  | { type: 'message.updated'; conversationId: string; message: MessageDto }
  | { type: 'conversation.updated'; conversation: ConversationListItemDto }
  | { type: 'ai.typing'; conversationId: string; active: boolean }
  | { type: 'inventory.low'; variantId: string; sku: string; productName: string; available: number }
  | { type: 'notification'; level: 'info' | 'warning'; title: string; body?: string };

export const REALTIME_NAMESPACE = '/realtime';
export const REALTIME_EVENT = 'event';
