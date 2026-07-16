import { parse } from 'node-html-parser';
import type { HTMLElement } from 'node-html-parser';
import type { ExtractionResult, PartialExtraction } from '../types';
import { extractHeuristics } from './heuristics';
import { extractJsonLd } from './jsonld';
import { extractMeta } from './meta';
import { extractMicrodata } from './microdata';

/**
 * Ordered strategy pipeline. Earlier strategies win on conflicts.
 * The future AI fallback (spec: out of v1 scope) is appended here as one more entry.
 */
const STRATEGIES: [string, (root: HTMLElement) => PartialExtraction][] = [
  ['json-ld', extractJsonLd],
  ['meta', extractMeta],
  ['microdata', extractMicrodata],
  ['heuristics', extractHeuristics],
];

export function extract(html: string, _url: string): ExtractionResult {
  const root = parse(html);
  const result: ExtractionResult = { methods: [] };
  for (const [name, strategy] of STRATEGIES) {
    const partial = strategy(root);
    let contributed = false;
    if (partial.title !== undefined && result.title === undefined) {
      result.title = partial.title;
      contributed = true;
    }
    // price and currency travel as a unit — a currency without its price is meaningless
    if (partial.price !== undefined && result.price === undefined) {
      result.price = partial.price;
      result.currency = partial.currency;
      contributed = true;
    }
    if (partial.inStock !== undefined && result.inStock === undefined) {
      result.inStock = partial.inStock;
      contributed = true;
    }
    if (contributed) result.methods.push(name);
  }
  return result;
}
