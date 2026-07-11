import type { Locale } from './i18n';

const ZERO_DECIMAL = new Set(['JPY', 'KRW']);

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

export function formatDate(iso: string | null, locale: Locale = 'en', neverLabel = 'never'): string {
  if (!iso) return neverLabel;
  return new Date(iso).toLocaleString(INTL_LOCALE[locale]);
}
