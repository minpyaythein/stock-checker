import type { HTMLElement } from 'node-html-parser';
import { amountToMinor, normalizeCurrency } from '../money';
import type { PartialExtraction } from '../types';
import { mapAvailability } from './availability';

const TITLE_KEYS = ['og:title'];
const PRICE_KEYS = ['product:price:amount', 'og:price:amount'];
const CURRENCY_KEYS = ['product:price:currency', 'og:price:currency'];
const AVAILABILITY_KEYS = ['product:availability', 'og:availability'];

function metaContent(root: HTMLElement, keys: string[]): string | undefined {
  for (const meta of root.querySelectorAll('meta')) {
    const key = meta.getAttribute('property') ?? meta.getAttribute('name');
    if (key && keys.includes(key)) {
      const content = meta.getAttribute('content')?.trim();
      if (content) return content;
    }
  }
  return undefined;
}

export function extractMeta(root: HTMLElement): PartialExtraction {
  const result: PartialExtraction = {};
  const title = metaContent(root, TITLE_KEYS);
  if (title) result.title = title;
  const currency = normalizeCurrency(metaContent(root, CURRENCY_KEYS));
  const amount = metaContent(root, PRICE_KEYS);
  if (amount) {
    const parsed = amountToMinor(amount, currency);
    if (parsed) {
      result.price = parsed.price;
      if (currency) result.currency = currency;
    }
  }
  const inStock = mapAvailability(metaContent(root, AVAILABILITY_KEYS));
  if (inStock !== undefined) result.inStock = inStock;
  return result;
}
