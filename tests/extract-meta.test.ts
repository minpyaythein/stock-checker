import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { extractMeta } from '../src/extract/meta';

describe('extractMeta', () => {
  it('extracts og/product meta tags', () => {
    const root = parse(`<html><head>
      <meta property="og:title" content="Wireless Mouse" />
      <meta property="product:price:amount" content="29.90" />
      <meta property="product:price:currency" content="EUR" />
      <meta property="product:availability" content="in stock" />
    </head></html>`);
    expect(extractMeta(root)).toEqual({ title: 'Wireless Mouse', price: 2990, currency: 'EUR', inStock: true });
  });

  it('supports og:price:* variants and name= attribute', () => {
    const root = parse(`<html><head>
      <meta name="og:price:amount" content="12800" />
      <meta name="og:price:currency" content="JPY" />
      <meta name="og:availability" content="oos" />
    </head></html>`);
    expect(extractMeta(root)).toEqual({ price: 12800, currency: 'JPY', inStock: false });
  });

  it('returns {} for pages without product meta', () => {
    const root = parse('<html><head><meta charset="utf-8" /></head></html>');
    expect(extractMeta(root)).toEqual({});
  });
});
