import type { HTMLElement } from 'node-html-parser';
import { parsePrice } from '../money';
import type { PartialExtraction } from '../types';

const OUT_OF_STOCK_PATTERNS = [
  /out of stock/i,
  /sold out/i,
  /currently unavailable/i,
  /在庫切れ/,
  /売り切れ/,
  /入荷待ち/,
];

const IN_STOCK_PATTERNS = [
  /in stock/i,
  /add to cart/i,
  /add to basket/i,
  /在庫あり/,
  /カートに入れる/,
];

export function extractHeuristics(root: HTMLElement): PartialExtraction {
  const result: PartialExtraction = {};
  const title = root.querySelector('title')?.text.trim();
  if (title) result.title = title;

  const body = root.text;
  if (OUT_OF_STOCK_PATTERNS.some((re) => re.test(body))) result.inStock = false;
  else if (IN_STOCK_PATTERNS.some((re) => re.test(body))) result.inStock = true;

  for (const el of root.querySelectorAll('*')) {
    const hint = `${el.getAttribute('class') ?? ''} ${el.getAttribute('id') ?? ''}`;
    if (!/price/i.test(hint)) continue;
    const parsed = parsePrice(el.text);
    if (parsed) {
      result.price = parsed.price;
      result.currency = parsed.currency;
      break;
    }
  }
  return result;
}
