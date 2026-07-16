import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { extractHeuristics } from '../src/extract/heuristics';

describe('extractHeuristics', () => {
  it('finds price in price-classed elements and stock keywords in text', () => {
    const root = parse(`<html><head><title>Gadget Store - Super Gadget</title></head><body>
      <div class="product-price">$79.00</div>
      <button>Add to cart</button>
    </body></html>`);
    expect(extractHeuristics(root)).toEqual({
      title: 'Gadget Store - Super Gadget',
      price: 7900,
      currency: 'USD',
      inStock: true,
    });
  });

  it('detects Japanese out-of-stock keywords and prefers OUT over IN signals', () => {
    const root = parse(`<html><head><title>ショップ</title></head><body>
      <span id="price">¥4,980</span>
      <button disabled>カートに入れる</button>
      <p>申し訳ございません。売り切れです。</p>
    </body></html>`);
    expect(extractHeuristics(root)).toEqual({ title: 'ショップ', price: 4980, currency: 'JPY', inStock: false });
  });

  it('skips price-classed elements without a currency marker', () => {
    const root = parse(`<body>
      <div class="price-note">Contact us</div>
      <div class="price">€15.50</div>
    </body>`);
    expect(extractHeuristics(root)).toEqual({ price: 1550, currency: 'EUR' });
  });

  it('returns {} on a page with no signals', () => {
    const root = parse('<body><p>Just a blog post about keyboards.</p></body>');
    expect(extractHeuristics(root)).toEqual({});
  });
});
