import type { HTMLElement } from 'node-html-parser';
import { amountToMinor, normalizeCurrency } from '../money';
import type { PartialExtraction } from '../types';
import { mapAvailability } from './availability';

type JsonObject = Record<string, unknown>;

export function extractJsonLd(root: HTMLElement): PartialExtraction {
  for (const script of root.querySelectorAll('script')) {
    if ((script.getAttribute('type') ?? '').toLowerCase() !== 'application/ld+json') continue;
    let data: unknown;
    try {
      data = JSON.parse(script.text);
    } catch {
      continue;
    }
    for (const node of flatten(data)) {
      if (!isProduct(node)) continue;
      const result = productToResult(node);
      if (Object.keys(result).length > 0) return result;
    }
  }
  return {};
}

function flatten(data: unknown): JsonObject[] {
  if (Array.isArray(data)) return data.flatMap(flatten);
  if (data && typeof data === 'object') {
    const obj = data as JsonObject;
    const graph = obj['@graph'];
    return [obj, ...(Array.isArray(graph) ? graph.flatMap(flatten) : [])];
  }
  return [];
}

function isProduct(node: JsonObject): boolean {
  const type = node['@type'];
  if (typeof type === 'string') return type === 'Product';
  if (Array.isArray(type)) return type.includes('Product');
  return false;
}

function firstOffer(offers: unknown): JsonObject | undefined {
  if (Array.isArray(offers)) return offers.find((o): o is JsonObject => !!o && typeof o === 'object');
  if (offers && typeof offers === 'object') return offers as JsonObject;
  return undefined;
}

function productToResult(node: JsonObject): PartialExtraction {
  const result: PartialExtraction = {};
  if (typeof node.name === 'string' && node.name.trim()) result.title = node.name.trim();
  const offer = firstOffer(node.offers);
  if (offer) {
    const currency = normalizeCurrency(typeof offer.priceCurrency === 'string' ? offer.priceCurrency : undefined);
    const raw = offer.price ?? offer.lowPrice;
    if (typeof raw === 'string' || typeof raw === 'number') {
      const parsed = amountToMinor(raw, currency);
      if (parsed) {
        result.price = parsed.price;
        if (parsed.currency) result.currency = parsed.currency;
      }
    }
    const inStock = mapAvailability(typeof offer.availability === 'string' ? offer.availability : undefined);
    if (inStock !== undefined) result.inStock = inStock;
  }
  return result;
}
