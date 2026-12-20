/**
 * Roles, permissions and enumerations shared by API and web.
 * The API is the single source of enforcement; the web app only uses these
 * to decide what to *show*. Never rely on the web check for security.
 */

export const LOCALES = ['en', 'si'] as const;
export type Locale = (typeof LOCALES)[number];

export const ROLE_KEYS = [
  'SUPER_ADMIN',
  'BUSINESS_OWNER',
  'DEVELOPER',
  'PACKING_STAFF',
  'DELIVERY_STAFF',
  'CUSTOMER_SUPPORT',
] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

/** Roles a business owner may assign to their own staff (never SUPER_ADMIN). */
export const TENANT_ROLE_KEYS = ROLE_KEYS.filter((r) => r !== 'SUPER_ADMIN') as Exclude<RoleKey, 'SUPER_ADMIN'>[];

/** Roles that must use multi-factor authentication. */
export const MFA_REQUIRED_ROLES: readonly RoleKey[] = ['SUPER_ADMIN', 'BUSINESS_OWNER', 'DEVELOPER'];

export const ROLE_LABELS: Record<RoleKey, string> = {
  SUPER_ADMIN: 'Super Admin',
  BUSINESS_OWNER: 'Business Owner',
  DEVELOPER: 'Developer',
  PACKING_STAFF: 'Packing Staff',
  DELIVERY_STAFF: 'Delivery Staff',
  CUSTOMER_SUPPORT: 'Customer Support',
};

/** Every permission in the system, with a short description (also seeded into the DB). */
export const PERMISSIONS = {
  'dashboard:view': 'View the overview dashboard',
  'products:read': 'View products and variants',
  'products:write': 'Create and edit products, variants, media and approved discounts',
  'inventory:read': 'View stock levels and movement history',
  'inventory:adjust': 'Adjust stock quantities',
  'customers:read': 'View customers',
  'customers:write': 'Edit customer details',
  'conversations:read': 'View conversations and messages',
  'conversations:reply': 'Send manual replies in conversations',
  'conversations:handover': 'Take over, pause and resume AI in conversations; add notes',
  'conversations:simulate': 'Use the simulated WhatsApp customer (development mode)',
  'orders:read': 'View orders',
  'orders:write': 'Create and edit orders',
  'packing:manage': 'Work the packing station',
  'shipments:manage': 'Manage courier and shipment information',
  'returns:manage': 'Manage returns and exchanges',
  'payments:manage': 'Manage payments, COD reconciliation and refunds',
  'ai:configure': 'Configure AI providers and credentials',
  'ai:train': 'Use the AI Training Studio',
  'knowledge:manage': 'Manage the knowledge base',
  'automation:manage': 'Manage workflow automation',
  'whatsapp:configure': 'Configure the WhatsApp integration',
  'reports:view': 'View reports and analytics',
  'staff:manage': 'Manage staff accounts and roles',
  'settings:manage': 'Manage business settings',
  'audit:read': 'View audit logs',
  'tenants:manage': 'Manage tenant accounts across the platform',
} as const;
export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

const TENANT_PERMISSIONS = ALL_PERMISSIONS.filter((p) => p !== 'tenants:manage');

/** Least-privilege mapping of roles to permissions. */
export const ROLE_PERMISSIONS: Record<RoleKey, readonly Permission[]> = {
  // Platform operator: manages tenant accounts, deliberately has no access to tenant business data.
  SUPER_ADMIN: ['tenants:manage', 'audit:read'],
  BUSINESS_OWNER: TENANT_PERMISSIONS.filter((p) => p !== 'ai:train'),
  DEVELOPER: [
    'dashboard:view',
    'products:read',
    'conversations:read',
    'conversations:simulate',
    'ai:configure',
    'ai:train',
    'knowledge:manage',
    'automation:manage',
    'whatsapp:configure',
    'audit:read',
  ],
  PACKING_STAFF: ['products:read', 'inventory:read', 'packing:manage', 'orders:read'],
  DELIVERY_STAFF: ['orders:read', 'shipments:manage'],
  CUSTOMER_SUPPORT: [
    'dashboard:view',
    'products:read',
    'inventory:read',
    'customers:read',
    'customers:write',
    'conversations:read',
    'conversations:reply',
    'conversations:handover',
    'orders:read',
    'returns:manage',
  ],
};

export function roleHasPermission(role: RoleKey, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/* ------------------------------------------------------------------ */
/* Enumerations mirrored from the database (Prisma enums)              */
/* ------------------------------------------------------------------ */

export const CONVERSATION_MODES = ['AI_ACTIVE', 'HANDOVER_PENDING', 'HUMAN_ACTIVE', 'AI_PAUSED'] as const;
export type ConversationMode = (typeof CONVERSATION_MODES)[number];

export const CONVERSATION_STATUSES = ['OPEN', 'RESOLVED', 'ARCHIVED'] as const;
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];

export const CHANNELS = ['WHATSAPP', 'SIMULATED'] as const;
export type Channel = (typeof CHANNELS)[number];

export const MESSAGE_DIRECTIONS = ['INBOUND', 'OUTBOUND'] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];

export const MESSAGE_SENDERS = ['CUSTOMER', 'AI', 'HUMAN', 'SYSTEM'] as const;
export type MessageSender = (typeof MESSAGE_SENDERS)[number];

export const MESSAGE_TYPES = ['TEXT', 'IMAGE', 'VIDEO', 'AUDIO', 'DOCUMENT', 'TEMPLATE'] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

export const MESSAGE_STATUSES = ['RECEIVED', 'QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

export const PRODUCT_STATUSES = ['DRAFT', 'ACTIVE', 'ARCHIVED'] as const;
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const MEDIA_TYPES = ['IMAGE', 'VIDEO'] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

export const ADJUSTMENT_TYPES = ['RECEIVE', 'ADJUSTMENT', 'WRITE_OFF'] as const;
export type AdjustmentType = (typeof ADJUSTMENT_TYPES)[number];

export const MOVEMENT_TYPES = [
  'INITIAL',
  'RECEIVE',
  'ADJUSTMENT',
  'RESERVE',
  'RELEASE',
  'SALE',
  'RETURN_RESTOCK',
  'WRITE_OFF',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export const NOTE_KINDS = ['NOTE', 'CALL_OUTCOME', 'DECISION'] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

export const USER_STATUSES = ['ACTIVE', 'DISABLED'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const TENANT_STATUSES = ['ACTIVE', 'SUSPENDED'] as const;
export type TenantStatus = (typeof TENANT_STATUSES)[number];

export const AI_PROVIDER_KEYS = ['MOCK', 'GEMINI', 'OPENAI', 'META_MUSE', 'CUSTOM'] as const;
export type AiProviderKey = (typeof AI_PROVIDER_KEYS)[number];

export const AI_CAPABILITIES = ['chat', 'toolCalling', 'streaming', 'transcription', 'vision'] as const;
export type AiCapability = (typeof AI_CAPABILITIES)[number];

/** Parts of the product that call an AI model. Each one can be pointed at its own connection (key + model). */
export const AI_MODULES = [
  'SALES_AGENT',
  'SUMMARIZATION',
  'TRAINING_STUDIO',
  'TRANSCRIPTION',
  'IMAGE_UNDERSTANDING',
  'ANALYSIS',
] as const;
export type AiModule = (typeof AI_MODULES)[number];

export interface AiModuleInfo {
  label: string;
  description: string;
  /** What a connection must support to be assigned to this module. */
  requires: AiCapability[];
  /** `active`: the module exists in this release and uses its assignment. `planned`: not built yet. */
  status: 'active' | 'planned';
  plannedPhase?: number;
}

export const AI_MODULE_INFO: Record<AiModule, AiModuleInfo> = {
  SALES_AGENT: {
    label: 'AI Sales Agent',
    description: 'Replies to customers in the inbox and uses the business tools (products, stock, offers, handover).',
    requires: ['chat', 'toolCalling'],
    status: 'active',
  },
  SUMMARIZATION: {
    label: 'Conversation summaries',
    description: 'Condenses long conversations so the Sales Agent stays within its token budget.',
    requires: ['chat'],
    status: 'planned',
    plannedPhase: 2,
  },
  TRAINING_STUDIO: {
    label: 'AI Training Studio',
    description: 'The internal chat where developers teach the AI and test changes.',
    requires: ['chat'],
    status: 'planned',
    plannedPhase: 4,
  },
  TRANSCRIPTION: {
    label: 'Voice transcription',
    description: 'Turns WhatsApp voice messages (Sinhala, English, Singlish) into text.',
    requires: ['transcription'],
    status: 'planned',
    plannedPhase: 4,
  },
  IMAGE_UNDERSTANDING: {
    label: 'Image understanding',
    description: 'Matches customer screenshots and photos against the product catalogue.',
    requires: ['vision'],
    status: 'planned',
    plannedPhase: 4,
  },
  ANALYSIS: {
    label: 'Conversation analysis',
    description: 'Finds mistakes and recurring questions and proposes training improvements.',
    requires: ['chat'],
    status: 'planned',
    plannedPhase: 4,
  },
};

/** WhatsApp only allows free-form replies within 24h of the customer's last message. */
export const WHATSAPP_SERVICE_WINDOW_HOURS = 24;

/**
 * Graph API version used for WhatsApp Cloud API calls unless an account overrides it. This is the version shown in
 * Meta's current send-message examples; it is configurable per account because Meta retires versions over time.
 */
export const WHATSAPP_DEFAULT_API_VERSION = 'v26.0';

/** Most WhatsApp numbers one business can connect here. A guard against runaway creation, not a Meta limit. */
export const WHATSAPP_MAX_ACCOUNTS_PER_TENANT = 10;

/** Same guard for AI connections. */
export const AI_MAX_CONNECTIONS_PER_TENANT = 20;
