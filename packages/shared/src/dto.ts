import type {
  AiCapability,
  AiModule,
  AiProviderKey,
  Channel,
  ConversationMode,
  ConversationStatus,
  Locale,
  MediaType,
  MessageDirection,
  MessageSender,
  MessageStatus,
  MessageType,
  MovementType,
  NoteKind,
  Permission,
  ProductStatus,
  RoleKey,
  TenantStatus,
  UserStatus,
} from './constants';

/** All timestamps are ISO-8601 strings in UTC. All money values are decimal strings ("2450.00"). */

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ApiError {
  statusCode: number;
  error: string;
  message: string;
  /** Field-level validation problems, keyed by dotted path. */
  issues?: Record<string, string[]>;
  requestId?: string;
}

/* ------------------------------- identity ------------------------------- */

export interface TenantSummaryDto {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  currency: string;
  defaultLocale: Locale;
}

export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: RoleKey;
  tenantId: string | null;
  locale: Locale;
  mfaEnabled: boolean;
  status: UserStatus;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface MeDto {
  user: UserDto;
  tenant: TenantSummaryDto | null;
  permissions: Permission[];
  /** Send as the `x-csrf-token` header on every POST/PUT/PATCH/DELETE. */
  csrfToken: string;
  /** True when the role requires MFA and the user has not enrolled yet. Only MFA endpoints work until then. */
  mfaSetupRequired: boolean;
  simulatorEnabled: boolean;
}

export type LoginResultDto =
  | { status: 'ok'; me: MeDto }
  | { status: 'mfa_required' };

export interface MfaSetupDto {
  /** Base32 secret, shown once so it can be typed into an authenticator app. */
  secret: string;
  otpauthUrl: string;
  qrDataUrl: string;
}

export interface MfaEnabledDto {
  /** Shown exactly once. Each code works once. */
  recoveryCodes: string[];
}

export interface SessionDto {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  ip: string | null;
  userAgent: string | null;
  current: boolean;
}

export interface StaffDto {
  id: string;
  name: string;
  email: string;
  role: RoleKey;
  status: UserStatus;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface TenantDto {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  timezone: string;
  userCount: number;
  createdAt: string;
}

/* ------------------------------- catalogue ------------------------------- */

export interface MediaDto {
  id: string;
  type: MediaType;
  /** Short-lived signed URL. Never store it; ask the API again when it expires. */
  url: string;
  mimeType: string;
  sizeBytes: number;
  sortOrder: number;
  altText: string | null;
}

export interface VariantDto {
  id: string;
  productId: string;
  sku: string;
  barcode: string | null;
  colour: string | null;
  size: string | null;
  costPrice: string;
  sellingPrice: string;
  discountedPrice: string | null;
  discountStartsAt: string | null;
  discountEndsAt: string | null;
  /** Price a customer pays right now (discount applied only while it is active). */
  effectivePrice: string;
  isActive: boolean;
  lowStockThreshold: number;
  onHand: number;
  reserved: number;
  available: number;
  lowStock: boolean;
}

export interface ProductListItemDto {
  id: string;
  name: string;
  category: string | null;
  brand: string | null;
  status: ProductStatus;
  coverUrl: string | null;
  variantCount: number;
  totalAvailable: number;
  lowStock: boolean;
  minPrice: string | null;
  maxPrice: string | null;
  updatedAt: string;
}

export interface ProductDto {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  brand: string | null;
  tags: string[];
  status: ProductStatus;
  /** Facts the AI is allowed to state about quality, material, care etc. */
  verifiedDetails: Record<string, string>;
  variants: VariantDto[];
  media: MediaDto[];
  createdAt: string;
  updatedAt: string;
}

/* ------------------------------- inventory ------------------------------- */

export interface InventoryRowDto {
  variantId: string;
  productId: string;
  productName: string;
  sku: string;
  colour: string | null;
  size: string | null;
  onHand: number;
  reserved: number;
  available: number;
  lowStockThreshold: number;
  lowStock: boolean;
  sellingPrice: string;
  updatedAt: string;
}

export interface InventoryMovementDto {
  id: string;
  variantId: string;
  type: MovementType;
  quantityChange: number;
  reservedChange: number;
  onHandAfter: number;
  reservedAfter: number;
  reason: string | null;
  createdBy: { id: string; name: string } | null;
  createdAt: string;
}

/* ------------------------------ conversations ------------------------------ */

export interface CustomerDto {
  id: string;
  name: string | null;
  phone: string;
  altPhone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  district: string | null;
  notes: string | null;
  tags: string[];
  firstContactSource: string | null;
  conversationId: string | null;
  lastMessageAt: string | null;
  createdAt: string;
}

export interface MessageDto {
  id: string;
  conversationId: string;
  direction: MessageDirection;
  sender: MessageSender;
  senderName: string | null;
  type: MessageType;
  body: string | null;
  status: MessageStatus;
  /** Why a FAILED message failed, as reported by WhatsApp. Null otherwise. */
  failureReason: string | null;
  createdAt: string;
}

/** One page of a conversation's messages, oldest first. `hasMore` means older messages exist. */
export interface MessagePageDto {
  items: MessageDto[];
  hasMore: boolean;
}

export interface SimulateInboundResultDto {
  conversationId: string;
  messageId: string;
  /** True when `externalId` had been seen before: the message was recognised and not stored again. */
  duplicate: boolean;
}

export interface ConversationListItemDto {
  id: string;
  customer: { id: string; name: string | null; phone: string };
  channel: Channel;
  /** The connected WhatsApp number this conversation runs on; null for simulated conversations without one. */
  whatsappAccount: { id: string; name: string } | null;
  mode: ConversationMode;
  status: ConversationStatus;
  lastMessage: { body: string | null; direction: MessageDirection; sender: MessageSender; createdAt: string } | null;
  lastMessageAt: string | null;
  unreadCount: number;
  assignedTo: { id: string; name: string } | null;
}

export interface NoteDto {
  id: string;
  kind: NoteKind;
  body: string;
  author: { id: string; name: string };
  createdAt: string;
}

export interface ConversationDetailDto extends ConversationListItemDto {
  customerDetail: CustomerDto;
  notes: NoteDto[];
  /** Whether WhatsApp's 24-hour customer-service window is still open for free-form replies. */
  serviceWindowOpen: boolean;
  serviceWindowClosesAt: string | null;
}

/* ---------------------------------- ai ---------------------------------- */

/** A kind of provider the owner can add a connection for. */
export interface AiProviderTypeDto {
  type: AiProviderKey;
  displayName: string;
  /** False when no adapter exists in this release. The UI shows the note and disables adding it. */
  available: boolean;
  note: string;
  /** `fixed`: the adapter uses `value`. `required`: the owner must enter one. `none`: no URL involved. */
  baseUrl: { mode: 'fixed' | 'required' | 'none'; value?: string };
  requiresApiKey: boolean;
  capabilities: Record<AiCapability, boolean>;
  /** Only model ids confirmed in the provider's official documentation. Free text is always allowed. */
  suggestedModels: string[];
  docsUrl: string | null;
  /** True for the offline simulated provider, which must be labelled as such everywhere it appears. */
  simulated: boolean;
}

/** One saved connection. The API key is never included. */
export interface AiConnectionDto {
  id: string;
  type: AiProviderKey;
  name: string;
  baseUrl: string | null;
  defaultModel: string | null;
  enabled: boolean;
  hasApiKey: boolean;
  simulated: boolean;
  pricing: { inputPer1M: string | null; outputPer1M: string | null };
  monthlySpendLimit: string | null;
  /** Estimated spend this calendar month (needs token prices; otherwise null). */
  spendThisMonth: string | null;
  lastTestedAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
  usedByModules: AiModule[];
  createdAt: string;
}

export interface AiModuleAssignmentDto {
  connectionId: string;
  connectionName: string;
  connectionType: AiProviderKey;
  model: string | null;
  fallbackConnectionId: string | null;
  fallbackConnectionName: string | null;
  fallbackModel: string | null;
}

export interface AiModuleDto {
  module: AiModule;
  label: string;
  description: string;
  status: 'active' | 'planned';
  plannedPhase: number | null;
  requiredCapabilities: AiCapability[];
  assignment: AiModuleAssignmentDto | null;
}

export interface AiTestResultDto {
  ok: boolean;
  latencyMs: number;
  message: string;
  /** Number of models the key can see, when the provider lists them. */
  modelCount: number | null;
}

export interface AiModelsDto {
  models: { id: string }[];
}

export interface AiUsageDto {
  days: number;
  requests: number;
  failures: number;
  promptTokens: number;
  completionTokens: number;
  avgLatencyMs: number;
  /** Estimate from the token prices entered on each connection; null when none have prices. */
  estimatedCost: string | null;
  byDay: { date: string; requests: number; tokens: number }[];
  byModule: { module: AiModule; requests: number; tokens: number }[];
  byConnection: { connectionId: string | null; name: string; type: AiProviderKey; requests: number; tokens: number; failures: number }[];
}

export interface TenantSettingsDto {
  name: string;
  slug: string;
  defaultLocale: Locale;
  timezone: string;
  currency: string;
  aiBatchWindowSeconds: number;
}

/* -------------------------------- whatsapp -------------------------------- */

/** One connected WhatsApp number. The access token and app secret are never included. */
export interface WhatsappAccountDto {
  id: string;
  name: string;
  phoneNumberId: string;
  wabaId: string | null;
  apiVersion: string;
  /** Cached from the last successful test; null until the account has been tested. */
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  enabled: boolean;
  isDefault: boolean;
  hasAccessToken: boolean;
  hasAppSecret: boolean;
  /** Paste into Meta's webhook configuration as the Callback URL. */
  webhookUrl: string;
  /**
   * Paste into Meta's webhook configuration as the Verify token. It only authorises the one-time subscription
   * handshake, so it is shown (to people allowed to configure WhatsApp) unlike the access token and app secret.
   */
  webhookVerifyToken: string;
  lastTestedAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
  /** When Meta last delivered a correctly signed webhook for this account. Null = none received yet. */
  lastWebhookAt: string | null;
  createdAt: string;
}

export interface WhatsappTestResultDto {
  ok: boolean;
  latencyMs: number;
  message: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
}

/* ------------------------------- dashboard ------------------------------- */

export interface DashboardDto {
  counts: {
    products: number;
    activeProducts: number;
    variants: number;
    lowStockVariants: number;
    customers: number;
    openConversations: number;
    humanActiveConversations: number;
    messages7d: number;
  };
  messagesByDay: { date: string; inbound: number; outbound: number }[];
  lowStock: InventoryRowDto[];
  recentConversations: ConversationListItemDto[];
  whatsapp: { accounts: number; enabledAccounts: number; lastWebhookAt: string | null };
  /** `salesAgent` is null when no connection is assigned, in which case customers get no AI replies. */
  ai: {
    salesAgent: { connectionName: string; type: AiProviderKey; model: string | null; simulated: boolean } | null;
    requests7d: number;
    tokens7d: number;
    avgLatencyMs: number;
  };
}

export interface AuditLogDto {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  actor: { id: string; name: string } | null;
  metadata: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
}

export interface MetaDto {
  appName: string;
  version: string;
  environment: string;
  simulatorEnabled: boolean;
}
