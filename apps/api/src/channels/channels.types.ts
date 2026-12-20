import type { Channel, MessageDto, MessageType } from '@forma/shared';

/**
 * Contracts between the conversation layer, the WhatsApp integration and the AI module. Each side is implemented by
 * a different module and wired through these abstract classes (they double as Nest injection tokens), so modules do
 * not import each other's internals and each can be tested with a fake of the other.
 *
 *   WhatsApp webhook ──InboundMessageHandler──▶ Conversations ──AiReplyScheduler──▶ AI (sales agent)
 *   AI ──ConversationGateway──▶ Conversations ──ChannelSender──▶ WhatsApp (outbound)
 *
 * Conversations is the only module that stores and broadcasts messages, for staff replies and AI replies alike.
 */

/* ------------------------------ inbound ------------------------------ */

export interface InboundMessageInput {
  tenantId: string;
  channel: Channel;
  /** The connected WhatsApp number it arrived on. Null only for simulated messages without an account. */
  whatsappAccountId: string | null;
  /** E.164 with a leading + */
  customerPhone: string;
  customerName: string | null;
  /**
   * Provider message id (WhatsApp `wamid…`) or a simulator id. The same (tenant, externalId) is stored once, which is
   * how duplicate webhook deliveries are made harmless.
   */
  externalId: string;
  type: MessageType;
  text: string | null;
  sentAt: Date;
  /** Provider extras kept with the message, e.g. click-to-WhatsApp ad referral. Never put secrets here. */
  metadata?: Record<string, unknown>;
}

export interface InboundResult {
  conversationId: string;
  messageId: string;
  /** True when the message had been stored before; nothing new was created and no AI reply was scheduled. */
  duplicate: boolean;
}

export type DeliveryState = 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';

export interface DeliveryStatusInput {
  tenantId: string;
  whatsappAccountId: string;
  /** Provider id of OUR outbound message (returned when it was sent). */
  externalId: string;
  status: DeliveryState;
  at: Date;
  failureReason?: string | null;
}

/** Implemented by the conversations module. */
export abstract class InboundMessageHandler {
  abstract ingestInbound(input: InboundMessageInput): Promise<InboundResult>;
  /** Unknown message ids are ignored (statuses can arrive for messages sent from outside FORMA). Never moves a status backwards. */
  abstract applyDeliveryStatus(input: DeliveryStatusInput): Promise<void>;
}

/* ------------------------------ outbound ----------------------------- */

export interface OutboundTextInput {
  tenantId: string;
  whatsappAccountId: string;
  /** E.164 with a leading + */
  to: string;
  text: string;
  /** When the customer last wrote. WhatsApp allows free-form replies only within 24 hours of this. */
  lastInboundAt: Date | null;
}

/** The 24-hour customer-service window is closed. Free-form text cannot be sent; approved templates (not built yet) can. */
export class WhatsappWindowClosedError extends Error {
  constructor() {
    super('The 24-hour WhatsApp reply window has closed. A message template is needed to contact this customer.');
    this.name = 'WhatsappWindowClosedError';
  }
}

/** Sending failed. `retryable` is true for timeouts, rate limits and 5xx responses. */
export class ChannelSendError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly providerCode?: string,
  ) {
    super(message);
    this.name = 'ChannelSendError';
  }
}

/** Implemented by the WhatsApp module. A successful result means the provider ACCEPTED the message, not that it was delivered. */
export abstract class ChannelSender {
  abstract sendText(input: OutboundTextInput): Promise<{ externalId: string }>;
}

/* ------------------------- conversation actions ----------------------- */

export interface SendOutboundInput {
  tenantId: string;
  conversationId: string;
  sender: 'HUMAN' | 'AI' | 'SYSTEM';
  /** The staff member, for HUMAN messages. */
  userId?: string | null;
  text: string;
  /**
   * Idempotency key. The same (tenant, clientMessageId) is stored and sent once; repeating it returns the stored
   * message with `duplicate: true`. AI replies use `ai-reply:<id of the last customer message they answer>`.
   */
  clientMessageId: string;
  /** Provenance kept with the message (AI connection id, model, usage log id…). Never secrets. */
  metadata?: Record<string, unknown>;
  /**
   * What an AI message is for. `reply` (default) is a normal sales reply and is only allowed while the conversation is
   * AI_ACTIVE. `handover_notice` is the "your request has been forwarded to the owner" message and is only allowed while
   * it is HANDOVER_PENDING. Ignored for HUMAN and SYSTEM senders.
   */
  purpose?: 'reply' | 'handover_notice';
}

/**
 * An AI message was dropped because the conversation is no longer in the state that allows it (a person took over, the
 * AI was paused, or a handover started) between the moment the AI began answering and the moment it tried to send.
 * Nothing was stored or sent. The AI module treats this as a normal outcome, not an error.
 */
export class AiReplyCancelledError extends Error {
  constructor(readonly mode: string) {
    super(`The AI reply was cancelled because the conversation is now ${mode}`);
    this.name = 'AiReplyCancelledError';
  }
}

export interface SendOutboundResult {
  message: MessageDto;
  duplicate: boolean;
}

export interface RequestHandoverInput {
  tenantId: string;
  conversationId: string;
  /** Why a person is needed, in plain words (shown to staff). */
  reason: string;
  /** Short summary of the conversation so far for the staff member who picks it up. */
  summary?: string;
  requestedBy: 'AI' | 'SYSTEM';
}

/**
 * Implemented by the conversations module: the one place outbound messages are stored, sent and broadcast, and where
 * conversation control state changes.
 */
export abstract class ConversationGateway {
  /**
   * Stores the message, sends it through `ChannelSender` (the simulated channel is "sent" locally and labelled as
   * simulated), retries retryable failures in the background, and emits realtime events.
   * Throws, storing nothing: `WhatsappWindowClosedError` when free-form text is not allowed on a WhatsApp conversation;
   * `AiReplyCancelledError` when `sender` is AI and the conversation mode does not allow that purpose (see `purpose`),
   * which is how queued AI messages are cancelled when a person takes over.
   */
  abstract sendText(input: SendOutboundInput): Promise<SendOutboundResult>;
  /** Moves the conversation to HANDOVER_PENDING, records why, and notifies staff in real time. Idempotent while pending. */
  abstract requestHandover(input: RequestHandoverInput): Promise<void>;
}

/* --------------------------------- AI -------------------------------- */

/** Implemented by the AI module; the conversation layer calls it after storing each inbound customer message. */
export abstract class AiReplyScheduler {
  abstract onCustomerMessage(input: { tenantId: string; conversationId: string; messageId: string }): Promise<void>;
}
