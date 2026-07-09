const ZERO_DECIMAL = new Set(['JPY', 'KRW']);

export function formatPrice(minor: number | null, currency: string | null): string {
  if (minor === null) return '—';
  if (!currency) return (minor / 100).toString();
  const digits = ZERO_DECIMAL.has(currency.toUpperCase()) ? 0 : 2;
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(minor / 10 ** digits);
  } catch {
    return `${minor / 10 ** digits} ${currency}`;
  }
}

export function formatDate(iso: string | null): string {
  if (!iso) return 'never';
  return new Date(iso).toLocaleString();
}
