/**
 * Money is stored as NUMERIC(12,2) in the database and travels over the API as a decimal string
 * ("2450.00") so that floating point never touches a price. Calculations use integer cents.
 */

const DECIMAL_RE = /^-?\d+(\.\d{1,2})?$/;

export function toCents(value: string | number): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new RangeError('Amount must be a finite number');
    return Math.round(value * 100);
  }
  const trimmed = value.trim();
  if (!DECIMAL_RE.test(trimmed)) throw new RangeError(`Invalid amount: ${value}`);
  const negative = trimmed.startsWith('-');
  const [whole = '0', frac = ''] = trimmed.replace('-', '').split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return negative ? -cents : cents;
}

export function fromCents(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const out = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  return negative ? `-${out}` : out;
}

export function formatMoney(amount: string | number, currency = 'LKR', locale = 'en-LK'): string {
  const n = typeof amount === 'number' ? amount : Number(amount);
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: n % 1 === 0 ? 0 : 2,
  }).format(n);
}
