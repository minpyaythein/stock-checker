import { describe, expect, it } from 'vitest';
import { extract } from '../src/extract';
import jsonld from './fixtures/jsonld.html';
import meta from './fixtures/meta.html';
import microdata from './fixtures/microdata.html';
import heuristicsJa from './fixtures/heuristics-ja.html';
import none from './fixtures/none.html';

const URL = 'https://shop.example/item';

describe('extract pipeline', () => {
  it('prefers JSON-LD over heuristics for conflicting fields, records contributing methods', () => {
    const r = extract(jsonld, URL);
    expect(r.title).toBe('Quantum Headphones');
    expect(r.price).toBe(19900); // NOT the heuristic $249.00
    expect(r.currency).toBe('USD');
    expect(r.inStock).toBe(true);
    expect(r.methods[0]).toBe('json-ld');
  });

  it('extracts from meta tags', () => {
    const r = extract(meta, URL);
    expect(r).toMatchObject({ title: 'Trail Running Shoes', price: 8995, currency: 'EUR', inStock: false });
    expect(r.methods).toContain('meta');
  });

  it('extracts from microdata', () => {
    const r = extract(microdata, URL);
    expect(r).toMatchObject({ title: 'Brake Pads', price: 3450, currency: 'USD', inStock: true });
    expect(r.methods).toContain('microdata');
  });

  it('falls back to heuristics on a Japanese page', () => {
    const r = extract(heuristicsJa, URL);
    expect(r).toMatchObject({ price: 8980, currency: 'JPY', inStock: true });
    expect(r.methods).toEqual(['heuristics']);
  });

  it('returns empty result with no methods on a signal-free page', () => {
    const r = extract(none, URL);
    expect(r.price).toBeUndefined();
    expect(r.inStock).toBeUndefined();
    // title may come from heuristics (<title> tag) — that alone must not imply product data
  });

  it('later strategies fill fields earlier ones missed', () => {
    // JSON-LD gives price only; heuristics can still contribute inStock
    const html = `<html><head>
      <script type="application/ld+json">{"@type":"Product","name":"X","offers":{"price":"10.00","priceCurrency":"USD"}}</script>
      </head><body><p>Out of stock</p></body></html>`;
    const r = extract(html, URL);
    expect(r.price).toBe(1000);
    expect(r.inStock).toBe(false);
    expect(r.methods).toEqual(['json-ld', 'heuristics']);
  });
});
