import { fromCents, toCents } from '@forma/shared';

type DecimalLike = { toString(): string };

/** Decimal(12,2) from the database to the API's decimal string ("2450.00"). */
export function moneyStr(value: DecimalLike | string | number): string {
  return fromCents(toCents(typeof value === 'number' ? value : value.toString()));
}

export interface DiscountFields {
  sellingPrice: DecimalLike;
  discountedPrice: DecimalLike | null;
  discountStartsAt: Date | null;
  discountEndsAt: Date | null;
}

/** An approved discount only applies inside its window. */
export function isDiscountActive(v: DiscountFields, now: Date = new Date()): boolean {
  if (v.discountedPrice === null) return false;
  if (v.discountStartsAt && v.discountStartsAt > now) return false;
  if (v.discountEndsAt && v.discountEndsAt <= now) return false;
  return true;
}

/** The price a customer pays right now. The backend, never the AI, decides this. */
export function effectivePrice(v: DiscountFields, now: Date = new Date()): string {
  return moneyStr(isDiscountActive(v, now) ? v.discountedPrice! : v.sellingPrice);
}

export function availableStock(inv: { onHand: number; reserved: number } | null | undefined): number {
  return inv ? Math.max(0, inv.onHand - inv.reserved) : 0;
}
