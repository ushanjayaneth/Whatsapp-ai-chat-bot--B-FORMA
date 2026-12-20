import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatRelativeTime(iso: string, locale: 'en' | 'si'): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const absSec = Math.round(Math.abs(diffMs) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale === 'si' ? 'si-LK' : 'en-LK', { numeric: 'auto' });
  if (absSec < 60) return rtf.format(-Math.round(diffMs / 1000), 'second');
  if (absSec < 3600) return rtf.format(-Math.round(diffMs / 60_000), 'minute');
  if (absSec < 86_400) return rtf.format(-Math.round(diffMs / 3_600_000), 'hour');
  return rtf.format(-Math.round(diffMs / 86_400_000), 'day');
}

export function formatDateTime(iso: string, locale: 'en' | 'si', timeZone = 'Asia/Colombo'): string {
  return new Intl.DateTimeFormat(locale === 'si' ? 'si-LK' : 'en-LK', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(iso));
}

export function formatLkr(amount: string | number): string {
  const num = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(num)) return String(amount);
  return `LKR ${new Intl.NumberFormat('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(num)}`;
}
