const ZERO_DECIMAL = new Set(['JPY', 'KRW']);

/** Accept only plausible ISO 4217 codes; anything else is unknown. */
export function normalizeCurrency(value: string | undefined | null): string | undefined {
  if (!value) return undefined;
  const v = value.trim().toUpperCase();
  return /^[A-Z]{3}$/.test(v) ? v : undefined;
}

const SYMBOL_CURRENCIES: [RegExp, string][] = [
  [/[¥￥]|円/, 'JPY'],
  [/€/, 'EUR'],
  [/£/, 'GBP'],
  [/₩/, 'KRW'],
  [/\$/, 'USD'],
];

export function minorUnitDigits(currency: string): number {
  return ZERO_DECIMAL.has(currency.toUpperCase()) ? 0 : 2;
}

/** Convert a structured amount (JSON-LD/meta/microdata value) to integer minor units. */
export function amountToMinor(
  amount: string | number,
  currency?: string,
): { price: number; currency?: string } | null {
  const value = typeof amount === 'number' ? amount : parseFloat(amount.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(value)) return null;
  const digits = currency ? minorUnitDigits(currency) : 2;
  return { price: Math.round(value * 10 ** digits), currency };
}

/** Parse a price out of free text. Requires an explicit currency marker to avoid garbage numbers. */
export function parsePrice(text: string): { price: number; currency: string } | null {
  const code = text.match(/\b(USD|EUR|GBP|JPY|KRW)\b/i)?.[1]?.toUpperCase();
  const symbol = SYMBOL_CURRENCIES.find(([re]) => re.test(text))?.[1];
  const currency = code ?? symbol;
  if (!currency) return null;
  const num = text.replace(/[, ]/g, '').match(/\d+(?:\.\d+)?/)?.[0];
  if (!num) return null;
  return { price: Math.round(parseFloat(num) * 10 ** minorUnitDigits(currency)), currency };
}

export function formatPrice(minor: number, currency: string | null): string {
  if (!currency) return (minor / 100).toString();
  const digits = minorUnitDigits(currency);
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(minor / 10 ** digits);
  } catch {
    return `${minor / 10 ** digits} ${currency}`;
  }
}
