import type { Locale } from './i18n';

const ZERO_DECIMAL = new Set(['JPY', 'KRW']);

/** "komodostation.com/product/steam-deck_jpy" — hostname + path, no scheme/query. */
export function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname + (u.pathname !== '/' ? u.pathname.replace(/\/$/, '') : '');
  } catch {
    return url;
  }
}

const INTL_LOCALE: Record<Locale, string> = { en: 'en-US', ja: 'ja-JP' };

export function formatPrice(minor: number | null, currency: string | null, locale: Locale = 'en'): string {
  if (minor === null) return '—';
  if (!currency) return (minor / 100).toString();
  const digits = ZERO_DECIMAL.has(currency.toUpperCase()) ? 0 : 2;
  try {
    return new Intl.NumberFormat(INTL_LOCALE[locale], { style: 'currency', currency }).format(
      minor / 10 ** digits,
    );
  } catch {
    return `${minor / 10 ** digits} ${currency}`;
  }
}

/** The bare currency symbol ("¥", "$") for input prefixes; falls back to the code. */
export function currencySymbol(currency: string, locale: Locale = 'en'): string {
  try {
    const parts = new Intl.NumberFormat(INTL_LOCALE[locale], {
      style: 'currency',
      currency,
    }).formatToParts(0);
    return parts.find((p) => p.type === 'currency')?.value ?? currency;
  } catch {
    return currency;
  }
}

function minorUnitDigits(currency: string): number {
  return ZERO_DECIMAL.has(currency.toUpperCase()) ? 0 : 2;
}

/** User-typed display amount ("49.99", "4980") → integer minor units; null if not a positive number. */
export function displayToMinor(value: string, currency: string): number | null {
  const n = Number(value.trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 10 ** minorUnitDigits(currency));
}

/** Integer minor units → plain display amount for an input field ("49.99", "4980"). */
export function minorToDisplay(minor: number, currency: string): string {
  return (minor / 10 ** minorUnitDigits(currency)).toString();
}

export function formatDate(iso: string | null, locale: Locale = 'en', neverLabel = 'never'): string {
  if (!iso) return neverLabel;
  return new Date(iso).toLocaleString(INTL_LOCALE[locale]);
}
