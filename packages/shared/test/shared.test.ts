import { describe, expect, it } from 'vitest';
import {
  ALL_PERMISSIONS,
  MFA_REQUIRED_ROLES,
  ROLE_KEYS,
  ROLE_PERMISSIONS,
  fromCents,
  formatMoney,
  inventoryAdjustSchema,
  maskPhone,
  normalizePhone,
  passwordSchema,
  phoneSchema,
  productCreateSchema,
  roleHasPermission,
  toCents,
  variantDiscountSchema,
  aiConnectionCreateSchema,
  whatsappAccountCreateSchema,
  whatsappAccountUpdateSchema,
} from '../src';

describe('normalizePhone', () => {
  it.each([
    ['0771234567', '+94771234567'],
    ['077 123 4567', '+94771234567'],
    ['+94 77 123 4567', '+94771234567'],
    ['94771234567', '+94771234567'],
    ['771234567', '+94771234567'],
    ['0094771234567', '+94771234567'],
    ['+447911123456', '+447911123456'],
  ])('normalises %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each(['', 'abc', '12345', '+94123', '077123456789012345'])('rejects %s', (input) => {
    expect(normalizePhone(input)).toBeNull();
  });

  it('works through the zod schema and masks for display', () => {
    expect(phoneSchema.parse('0712345678')).toBe('+94712345678');
    expect(phoneSchema.safeParse('nope').success).toBe(false);
    expect(maskPhone('+94771234567')).toBe('+•••••••4567');
  });
});

describe('money', () => {
  it('converts without floating point drift', () => {
    expect(toCents('2450.00')).toBe(245000);
    expect(toCents('0.1')).toBe(10);
    expect(toCents(19.99)).toBe(1999);
    expect(fromCents(245000)).toBe('2450.00');
    expect(fromCents(5)).toBe('0.05');
    expect(fromCents(-1999)).toBe('-19.99');
  });

  it('rejects malformed amounts', () => {
    expect(() => toCents('12.345')).toThrow();
    expect(() => toCents('abc')).toThrow();
    expect(() => toCents(Number.NaN)).toThrow();
  });

  it('formats LKR', () => {
    expect(formatMoney('2450.00')).toContain('2,450');
  });
});

describe('RBAC matrix', () => {
  it('only references known permissions', () => {
    for (const role of ROLE_KEYS) {
      for (const p of ROLE_PERMISSIONS[role]) expect(ALL_PERMISSIONS).toContain(p);
    }
  });

  it('keeps the platform operator away from tenant business data', () => {
    expect(roleHasPermission('SUPER_ADMIN', 'tenants:manage')).toBe(true);
    for (const p of ['products:read', 'customers:read', 'conversations:read', 'orders:read'] as const) {
      expect(roleHasPermission('SUPER_ADMIN', p)).toBe(false);
    }
  });

  it('only the platform operator can manage tenants', () => {
    for (const role of ROLE_KEYS.filter((r) => r !== 'SUPER_ADMIN')) {
      expect(roleHasPermission(role, 'tenants:manage')).toBe(false);
    }
  });

  it('applies least privilege to fulfilment staff', () => {
    expect(roleHasPermission('PACKING_STAFF', 'packing:manage')).toBe(true);
    expect(roleHasPermission('PACKING_STAFF', 'staff:manage')).toBe(false);
    expect(roleHasPermission('PACKING_STAFF', 'inventory:adjust')).toBe(false);
    expect(roleHasPermission('DELIVERY_STAFF', 'conversations:read')).toBe(false);
    expect(roleHasPermission('CUSTOMER_SUPPORT', 'staff:manage')).toBe(false);
  });

  it('requires MFA for every privileged role', () => {
    expect([...MFA_REQUIRED_ROLES].sort()).toEqual(['BUSINESS_OWNER', 'DEVELOPER', 'SUPER_ADMIN']);
  });
});

describe('request schemas', () => {
  it('enforces the password policy', () => {
    expect(passwordSchema.safeParse('short').success).toBe(false);
    expect(passwordSchema.safeParse('password1234').success).toBe(false);
    expect(passwordSchema.safeParse('Forma-Demo-2026!').success).toBe(true);
  });

  it('rejects fractional cents and negative prices', () => {
    const base = { name: 'Tee', variants: [{ sku: 'TEE-1', costPrice: 100, sellingPrice: 250 }] };
    expect(productCreateSchema.safeParse(base).success).toBe(true);
    expect(productCreateSchema.safeParse({ ...base, variants: [{ sku: 'TEE-1', costPrice: 100, sellingPrice: 250.555 }] }).success).toBe(false);
    expect(productCreateSchema.safeParse({ ...base, variants: [{ sku: 'TEE-1', costPrice: -1, sellingPrice: 250 }] }).success).toBe(false);
  });

  it('rejects zero stock adjustments and missing reasons', () => {
    expect(inventoryAdjustSchema.safeParse({ delta: 0, type: 'ADJUSTMENT', reason: 'recount' }).success).toBe(false);
    expect(inventoryAdjustSchema.safeParse({ delta: 5, type: 'RECEIVE', reason: '' }).success).toBe(false);
    expect(inventoryAdjustSchema.safeParse({ delta: 5, type: 'RECEIVE', reason: 'New batch' }).success).toBe(true);
  });

  it('validates discount windows', () => {
    const ok = { discountedPrice: 200, startsAt: '2026-12-01T00:00:00.000Z', endsAt: '2026-12-31T00:00:00.000Z' };
    expect(variantDiscountSchema.safeParse(ok).success).toBe(true);
    expect(variantDiscountSchema.safeParse({ ...ok, endsAt: '2026-11-01T00:00:00.000Z' }).success).toBe(false);
    expect(variantDiscountSchema.safeParse({ discountedPrice: null }).success).toBe(true);
  });
});

describe('AI connection schemas', () => {
  it('needs a key for real providers but not for the mock', () => {
    expect(aiConnectionCreateSchema.safeParse({ type: 'MOCK', name: 'Mock' }).success).toBe(true);
    expect(aiConnectionCreateSchema.safeParse({ type: 'OPENAI', name: 'Main' }).success).toBe(false);
    expect(aiConnectionCreateSchema.safeParse({ type: 'OPENAI', name: 'Main', apiKey: 'sk-test-0123456789' }).success).toBe(true);
  });

  it('rejects keys with spaces or line breaks, which usually mean a bad paste', () => {
    expect(aiConnectionCreateSchema.safeParse({ type: 'OPENAI', name: 'Main', apiKey: 'sk-test 0123456789' }).success).toBe(false);
    expect(aiConnectionCreateSchema.safeParse({ type: 'OPENAI', name: 'Main', apiKey: 'sk-test-01234\n56789' }).success).toBe(false);
  });

  it('requires a base URL for custom endpoints', () => {
    const base = { type: 'CUSTOM', name: 'Local', apiKey: 'abcdefgh12345678' } as const;
    expect(aiConnectionCreateSchema.safeParse(base).success).toBe(false);
    expect(aiConnectionCreateSchema.safeParse({ ...base, baseUrl: 'https://llm.example.com/v1' }).success).toBe(true);
  });

  it('requires token prices when a spend limit is set', () => {
    const base = { type: 'OPENAI', name: 'Main', apiKey: 'sk-test-0123456789', monthlySpendLimit: 20 } as const;
    expect(aiConnectionCreateSchema.safeParse(base).success).toBe(false);
    expect(aiConnectionCreateSchema.safeParse({ ...base, inputPricePer1M: 1.25, outputPricePer1M: 4.25 }).success).toBe(true);
  });
});

describe('WhatsApp account schemas', () => {
  const valid = {
    name: 'Main shop',
    phoneNumberId: '106540352242922',
    accessToken: 'EAAJ1234567890abcdefghijklmnop',
    appSecret: '0123456789abcdef0123456789abcdef',
  };

  it('accepts a complete account and treats the optional fields as optional', () => {
    expect(whatsappAccountCreateSchema.safeParse(valid).success).toBe(true);
    expect(whatsappAccountCreateSchema.safeParse({ ...valid, wabaId: '102290129340398', apiVersion: 'v26.0' }).success).toBe(true);
  });

  it('rejects a phone number where the phone number ID is expected', () => {
    expect(whatsappAccountCreateSchema.safeParse({ ...valid, phoneNumberId: '+94771234567' }).success).toBe(false);
    expect(whatsappAccountCreateSchema.safeParse({ ...valid, phoneNumberId: '12' }).success).toBe(false);
  });

  it('requires both credentials on create but allows replacing one on update', () => {
    expect(whatsappAccountCreateSchema.safeParse({ ...valid, accessToken: undefined }).success).toBe(false);
    expect(whatsappAccountCreateSchema.safeParse({ ...valid, appSecret: undefined }).success).toBe(false);
    expect(whatsappAccountUpdateSchema.safeParse({ accessToken: 'EAAJnewtoken1234567890abcdef' }).success).toBe(true);
    expect(whatsappAccountUpdateSchema.safeParse({}).success).toBe(true);
  });

  it('keeps the phone number ID immutable and the default flag one-way', () => {
    const parsed = whatsappAccountUpdateSchema.parse({ name: 'Renamed', phoneNumberId: '999999999' } as never);
    expect('phoneNumberId' in parsed).toBe(false);
    expect(whatsappAccountUpdateSchema.safeParse({ makeDefault: false }).success).toBe(false);
    expect(whatsappAccountUpdateSchema.safeParse({ makeDefault: true }).success).toBe(true);
  });

  it('rejects tokens and secrets with whitespace', () => {
    expect(whatsappAccountCreateSchema.safeParse({ ...valid, accessToken: 'EAAJ 1234567890abcdefghij' }).success).toBe(false);
    expect(whatsappAccountCreateSchema.safeParse({ ...valid, appSecret: '0123 456789abcdef0123456789abcdef' }).success).toBe(false);
  });
});
