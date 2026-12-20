/**
 * Normalise a phone number to E.164 (`+94771234567`).
 * Local-format numbers (`077 123 4567`, `0771234567`, `771234567`) are assumed to be Sri Lankan.
 * Returns `null` when the input cannot be a valid number.
 */
export function normalizePhone(input: string, defaultCountryCode = '94'): string | null {
  let s = input.trim().replace(/[\s\-().]/g, '');
  if (!s) return null;

  if (s.startsWith('+')) s = s.slice(1);
  else if (s.startsWith('00')) s = s.slice(2);
  else if (s.startsWith('0')) s = defaultCountryCode + s.slice(1);
  else if (defaultCountryCode === '94' && s.length === 9) s = defaultCountryCode + s;

  if (!/^\d{8,15}$/.test(s)) return null;
  // Sri Lankan numbers are +94 followed by exactly nine digits.
  if (s.startsWith('94') && s.length !== 11) return null;
  return `+${s}`;
}

/** Mask all but the last four digits, for logs and list views that do not need the full number. */
export function maskPhone(e164: string): string {
  const digits = e164.replace(/\D/g, '');
  if (digits.length <= 4) return e164;
  return `+${'•'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}
