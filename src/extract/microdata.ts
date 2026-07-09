import type { HTMLElement } from 'node-html-parser';
import { amountToMinor, normalizeCurrency } from '../money';
import type { PartialExtraction } from '../types';
import { mapAvailability } from './availability';

export function extractMicrodata(root: HTMLElement): PartialExtraction {
  const result: PartialExtraction = {};
  let rawPrice: string | undefined;
  let currency: string | undefined;
  for (const el of root.querySelectorAll('*')) {
    const prop = el.getAttribute('itemprop');
    if (!prop) continue;
    const value = (el.getAttribute('content') ?? el.getAttribute('href') ?? el.text).trim();
    if (!value) continue;
    if (prop === 'name' && result.title === undefined) result.title = value;
    if (prop === 'price' && rawPrice === undefined) rawPrice = value;
    if (prop === 'priceCurrency' && currency === undefined) currency = normalizeCurrency(value);
    if (prop === 'availability' && result.inStock === undefined) {
      const mapped = mapAvailability(value);
      if (mapped !== undefined) result.inStock = mapped;
    }
  }
  if (rawPrice !== undefined) {
    const parsed = amountToMinor(rawPrice, currency);
    if (parsed) {
      result.price = parsed.price;
      result.currency = parsed.currency ?? currency;
    }
  }
  return result;
}
