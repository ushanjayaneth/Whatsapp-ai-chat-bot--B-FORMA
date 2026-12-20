import { z } from 'zod';
import {
  ADJUSTMENT_TYPES,
  AI_MODULES,
  AI_PROVIDER_KEYS,
  CONVERSATION_MODES,
  CONVERSATION_STATUSES,
  LOCALES,
  NOTE_KINDS,
  PRODUCT_STATUSES,
  TENANT_ROLE_KEYS,
  TENANT_STATUSES,
  USER_STATUSES,
} from './constants';
import { normalizePhone } from './phone';

/* ------------------------------ primitives ------------------------------ */

export const emailSchema = z.string().trim().toLowerCase().email().max(254);

export const phoneSchema = z
  .string()
  .trim()
  .max(32)
  .transform((v, ctx) => {
    const normalised = normalizePhone(v);
    if (!normalised) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid phone number' });
      return z.NEVER;
    }
    return normalised;
  });

const COMMON_PASSWORDS = new Set([
  'password1234',
  'passw0rd1234',
  'qwerty123456',
  '123456789012',
  'letmein12345',
  'administrator',
  'forma12345678',
]);

/** Length over composition rules (NIST 800-63B): 12+ characters, not an obvious password. */
export const passwordSchema = z
  .string()
  .min(12, 'Use at least 12 characters')
  .max(128, 'Use at most 128 characters')
  .refine((v) => !COMMON_PASSWORDS.has(v.toLowerCase()), 'That password is too common');

/** Decimal money with at most two fraction digits. */
export const moneySchema = z
  .number()
  .min(0)
  .max(99_999_999.99)
  .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, 'At most two decimal places');

const shortText = (max = 200) => z.string().trim().min(1).max(max);
const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional();

export const uuidSchema = z.string().uuid();

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type Pagination = z.infer<typeof paginationSchema>;

/* --------------------------------- auth --------------------------------- */

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(256) });
export type LoginInput = z.infer<typeof loginSchema>;

/** TOTP code (6 digits) or a recovery code (xxxx-xxxx). */
export const mfaCodeSchema = z.object({ code: z.string().trim().min(6).max(16) });
export const mfaEnableSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code') });
export const mfaDisableSchema = z.object({ password: z.string().min(1).max(256), code: z.string().trim().min(6).max(16) });

export type MfaCodeInput = z.infer<typeof mfaCodeSchema>;
export type MfaEnableInput = z.infer<typeof mfaEnableSchema>;
export type MfaDisableInput = z.infer<typeof mfaDisableSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const updateProfileSchema = z.object({
  name: shortText(120).optional(),
  locale: z.enum(LOCALES).optional(),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

/* ------------------------------- catalogue ------------------------------- */

export const variantFields = {
  sku: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._\-/]*$/, 'Letters, digits and . _ - / only'),
  barcode: optionalText(64),
  colour: optionalText(60),
  size: optionalText(60),
  costPrice: moneySchema,
  sellingPrice: moneySchema,
  lowStockThreshold: z.number().int().min(0).max(100_000),
  isActive: z.boolean(),
};

export const variantCreateSchema = z.object({
  sku: variantFields.sku,
  barcode: variantFields.barcode,
  colour: variantFields.colour,
  size: variantFields.size,
  costPrice: variantFields.costPrice,
  sellingPrice: variantFields.sellingPrice,
  lowStockThreshold: variantFields.lowStockThreshold.default(5),
  isActive: variantFields.isActive.default(true),
  initialStock: z.number().int().min(0).max(1_000_000).default(0),
});
export type VariantCreateInput = z.infer<typeof variantCreateSchema>;

export const variantUpdateSchema = z
  .object({
    sku: variantFields.sku,
    barcode: variantFields.barcode,
    colour: variantFields.colour,
    size: variantFields.size,
    costPrice: variantFields.costPrice,
    sellingPrice: variantFields.sellingPrice,
    lowStockThreshold: variantFields.lowStockThreshold,
    isActive: variantFields.isActive,
  })
  .partial();
export type VariantUpdateInput = z.infer<typeof variantUpdateSchema>;

/** An approved, time-boxed discount on a variant. Pass `discountedPrice: null` to clear it. */
export const variantDiscountSchema = z
  .object({
    discountedPrice: moneySchema.nullable(),
    startsAt: z.string().datetime().nullable().optional(),
    endsAt: z.string().datetime().nullable().optional(),
  })
  .refine((v) => !v.startsAt || !v.endsAt || new Date(v.startsAt) < new Date(v.endsAt), {
    message: 'Discount must end after it starts',
    path: ['endsAt'],
  });
export type VariantDiscountInput = z.infer<typeof variantDiscountSchema>;

const verifiedDetailsSchema = z
  .record(z.string().trim().min(1).max(60), z.string().trim().max(500))
  .refine((r) => Object.keys(r).length <= 30, 'At most 30 verified details');

export const productCreateSchema = z.object({
  name: shortText(160),
  description: optionalText(4000),
  category: optionalText(80),
  brand: optionalText(80),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  status: z.enum(PRODUCT_STATUSES).default('DRAFT'),
  verifiedDetails: verifiedDetailsSchema.default({}),
  variants: z.array(variantCreateSchema).min(1).max(100),
});
export type ProductCreateInput = z.infer<typeof productCreateSchema>;

export const productUpdateSchema = productCreateSchema.omit({ variants: true }).partial();
export type ProductUpdateInput = z.infer<typeof productUpdateSchema>;

export const productListQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  status: z.enum(PRODUCT_STATUSES).optional(),
});

/* ------------------------------- inventory ------------------------------- */

export const inventoryAdjustSchema = z.object({
  /** Signed change to on-hand stock. Positive receives stock, negative removes it. */
  delta: z
    .number()
    .int()
    .min(-1_000_000)
    .max(1_000_000)
    .refine((v) => v !== 0, 'Change must not be zero'),
  type: z.enum(ADJUSTMENT_TYPES),
  reason: z.string().trim().min(3, 'Give a short reason').max(200),
});
export type InventoryAdjustInput = z.infer<typeof inventoryAdjustSchema>;

export const inventoryListQuerySchema = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  lowStock: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

/* ------------------------------- customers ------------------------------- */

export const customerUpdateSchema = z
  .object({
    name: optionalText(120),
    altPhone: phoneSchema.nullable().optional(),
    email: emailSchema.nullable().optional(),
    address: optionalText(300),
    city: optionalText(80),
    district: optionalText(80),
    notes: optionalText(2000),
    tags: z.array(z.string().trim().min(1).max(40)).max(20),
  })
  .partial();
export type CustomerUpdateInput = z.infer<typeof customerUpdateSchema>;

export const customerListQuerySchema = paginationSchema.extend({ search: z.string().trim().max(100).optional() });

/* ----------------------------- conversations ----------------------------- */

export const conversationListQuerySchema = paginationSchema.extend({
  mode: z.enum(CONVERSATION_MODES).optional(),
  status: z.enum(CONVERSATION_STATUSES).optional(),
  search: z.string().trim().max(100).optional(),
});

export const messageListQuerySchema = z.object({
  before: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const sendMessageSchema = z.object({
  body: z.string().trim().min(1).max(4096),
  /** Client-generated id so a retried request cannot send the same message twice. */
  clientMessageId: z.string().uuid().optional(),
});

export const setConversationModeSchema = z.object({ mode: z.enum(['HUMAN_ACTIVE', 'AI_ACTIVE', 'AI_PAUSED']) });

export const addNoteSchema = z.object({ kind: z.enum(NOTE_KINDS).default('NOTE'), body: z.string().trim().min(1).max(4000) });

/** Development-mode only: pretend to be a customer sending a WhatsApp message. */
export const simulateInboundSchema = z.object({
  phone: phoneSchema,
  name: optionalText(120),
  text: z.string().trim().min(1).max(2000),
  /** Provide to test duplicate-delivery handling: the same id is only ever stored once. */
  externalId: z.string().trim().min(1).max(120).optional(),
  /** Pretend the message arrived on this connected WhatsApp number (still simulated: nothing is sent to Meta). */
  whatsappAccountId: uuidSchema.nullable().optional(),
});
export type SimulateInboundInput = z.infer<typeof simulateInboundSchema>;

/* -------------------------------- whatsapp -------------------------------- */

/** Meta access tokens are long printable-ASCII strings. */
export const whatsappAccessTokenSchema = z
  .string()
  .trim()
  .min(20, 'That looks too short for a WhatsApp access token')
  .max(1000, 'That looks too long for a WhatsApp access token')
  .regex(/^[\x21-\x7E]+$/, 'An access token has no spaces or line breaks');

/** The Meta app secret (App settings → Basic). Used only to verify that webhook calls really come from Meta. */
export const whatsappAppSecretSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9]{16,64}$/, 'The app secret is letters and digits only (normally 32 characters)');

const metaIdSchema = (label: string) => z.string().trim().regex(/^\d{5,24}$/, `${label} is digits only`);

const whatsappAccountBase = z.object({
  /** Label chosen by the owner, unique within the business, e.g. "Main shop". */
  name: shortText(60),
  /** Meta's "Phone number ID". Not the phone number itself. */
  phoneNumberId: metaIdSchema('The phone number ID'),
  /** WhatsApp Business Account ID. Optional now; needed for message templates later. */
  wabaId: metaIdSchema('The WhatsApp Business Account ID').nullable().optional(),
  /** Graph API version, e.g. v26.0. */
  apiVersion: z
    .string()
    .trim()
    .regex(/^v\d{1,3}\.\d{1,2}$/, 'Use a version like v26.0')
    .optional(),
  /** Write-only: stored encrypted and never returned. */
  accessToken: whatsappAccessTokenSchema,
  /** Write-only: stored encrypted and never returned. */
  appSecret: whatsappAppSecretSchema,
});

export const whatsappAccountCreateSchema = whatsappAccountBase.extend({
  makeDefault: z.boolean().optional(),
});
export type WhatsappAccountCreateInput = z.infer<typeof whatsappAccountCreateSchema>;

/**
 * The phone number ID cannot be changed after creation (conversation history belongs to that number): add a new
 * account instead. Credentials are replaced only when provided.
 */
export const whatsappAccountUpdateSchema = whatsappAccountBase
  .omit({ phoneNumberId: true })
  .partial()
  .extend({
    enabled: z.boolean().optional(),
    /** Only `true` is meaningful: another account is made the default by making it the default itself. */
    makeDefault: z.literal(true).optional(),
    /** Generate a new webhook verify token. The webhook must then be re-verified in Meta's console. */
    regenerateVerifyToken: z.literal(true).optional(),
  });
export type WhatsappAccountUpdateInput = z.infer<typeof whatsappAccountUpdateSchema>;

/* ---------------------------------- staff --------------------------------- */

export const staffCreateSchema = z.object({
  name: shortText(120),
  email: emailSchema,
  roleKey: z.enum(TENANT_ROLE_KEYS as [string, ...string[]]),
  password: passwordSchema,
});
export type StaffCreateInput = z.infer<typeof staffCreateSchema>;

export const staffUpdateSchema = z
  .object({
    name: shortText(120),
    roleKey: z.enum(TENANT_ROLE_KEYS as [string, ...string[]]),
    status: z.enum(USER_STATUSES),
  })
  .partial();
export type StaffUpdateInput = z.infer<typeof staffUpdateSchema>;

/* -------------------------------- platform -------------------------------- */

export const tenantCreateSchema = z.object({
  name: shortText(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(40)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Lowercase letters, digits and hyphens'),
  ownerName: shortText(120),
  ownerEmail: emailSchema,
  ownerPassword: passwordSchema,
});
export type TenantCreateInput = z.infer<typeof tenantCreateSchema>;

export const tenantUpdateSchema = z.object({ status: z.enum(TENANT_STATUSES) });

/* ----------------------------------- ai ----------------------------------- */

/** API keys are printable ASCII tokens: this rejects pasted whitespace, newlines and stray quotes early. */
export const apiKeySchema = z
  .string()
  .trim()
  .min(8, 'That looks too short for an API key')
  .max(500, 'That looks too long for an API key')
  .regex(/^[\x21-\x7E]+$/, 'An API key has no spaces or line breaks');

const tokenPriceSchema = z.number().min(0).max(100_000).nullable().optional();

const aiConnectionBase = z.object({
  /** Label chosen by the owner, unique within the business. */
  name: shortText(60),
  /** Only accepted for CUSTOM connections. */
  baseUrl: z.string().trim().url('Enter a full URL, e.g. https://api.example.com/v1').max(300).optional(),
  defaultModel: z.string().trim().min(1).max(120).optional(),
  /** Write-only: stored encrypted and never returned. */
  apiKey: apiKeySchema.optional(),
  /** Price per 1M tokens, used only for cost estimates and the monthly spend limit. */
  inputPricePer1M: tokenPriceSchema,
  outputPricePer1M: tokenPriceSchema,
  monthlySpendLimit: z.number().min(0).max(100_000_000).nullable().optional(),
});

export const aiConnectionCreateSchema = aiConnectionBase
  .extend({ type: z.enum(AI_PROVIDER_KEYS) })
  .superRefine((v, ctx) => {
    if (v.type !== 'MOCK' && !v.apiKey) ctx.addIssue({ code: 'custom', path: ['apiKey'], message: 'Paste the API key' });
    if (v.type === 'CUSTOM' && !v.baseUrl) ctx.addIssue({ code: 'custom', path: ['baseUrl'], message: 'Enter the API base URL' });
    if (v.monthlySpendLimit != null && (v.inputPricePer1M == null || v.outputPricePer1M == null)) {
      ctx.addIssue({ code: 'custom', path: ['inputPricePer1M'], message: 'Enter the token prices so the spend limit can be calculated' });
    }
  });
export type AiConnectionCreateInput = z.infer<typeof aiConnectionCreateSchema>;

export const aiConnectionUpdateSchema = aiConnectionBase.partial().extend({ enabled: z.boolean().optional() });
export type AiConnectionUpdateInput = z.infer<typeof aiConnectionUpdateSchema>;

export const aiModuleAssignSchema = z.object({
  connectionId: uuidSchema,
  /** Overrides the connection's default model for this module. */
  model: z.string().trim().min(1).max(120).nullable().optional(),
  fallbackConnectionId: uuidSchema.nullable().optional(),
  fallbackModel: z.string().trim().min(1).max(120).nullable().optional(),
});
export type AiModuleAssignInput = z.infer<typeof aiModuleAssignSchema>;

export const aiModuleParamSchema = z.object({ module: z.enum(AI_MODULES) });

export const aiTestSchema = z.object({ model: z.string().trim().min(1).max(120).optional() });

export const aiUsageQuerySchema = z.object({ days: z.coerce.number().int().min(1).max(90).default(7) });

export const tenantSettingsUpdateSchema = z
  .object({
    name: shortText(120),
    defaultLocale: z.enum(LOCALES),
    /** How long to wait for further short messages before the AI answers them together. 0 answers immediately. */
    aiBatchWindowSeconds: z.number().int().min(0).max(30),
  })
  .partial();
export type TenantSettingsUpdateInput = z.infer<typeof tenantSettingsUpdateSchema>;

export const auditListQuerySchema = paginationSchema.extend({
  action: z.string().trim().max(80).optional(),
});
