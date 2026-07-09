import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { extractMicrodata } from '../src/extract/microdata';

describe('extractMicrodata', () => {
  it('extracts itemprop values, preferring content attributes', () => {
    const root = parse(`<div itemscope itemtype="https://schema.org/Product">
      <h1 itemprop="name">USB-C Hub</h1>
      <span itemprop="price" content="49.99">$49.99</span>
      <meta itemprop="priceCurrency" content="USD" />
      <link itemprop="availability" href="https://schema.org/InStock" />
    </div>`);
    expect(extractMicrodata(root)).toEqual({ title: 'USB-C Hub', price: 4999, currency: 'USD', inStock: true });
  });

  it('parses price from element text when there is no content attribute', () => {
    const root = parse(`<div>
      <span itemprop="price">1,299.00</span>
      <span itemprop="priceCurrency">gbp</span>
    </div>`);
    expect(extractMicrodata(root)).toEqual({ price: 129900, currency: 'GBP' });
  });

  it('returns {} when no itemprops are present', () => {
    const root = parse('<div><p>hello</p></div>');
    expect(extractMicrodata(root)).toEqual({});
  });

  it('stores price but drops currency when priceCurrency is not a valid ISO 4217 code', () => {
    const root = parse(`<div>
      <span itemprop="price" content="10.00">$10</span>
      <span itemprop="priceCurrency">US$</span>
    </div>`);
    const result = extractMicrodata(root);
    expect(result.price).toBeDefined();
    expect(result.currency).toBeUndefined();
  });
});
