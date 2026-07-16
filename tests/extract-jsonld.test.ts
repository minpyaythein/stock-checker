import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { extractJsonLd } from '../src/extract/jsonld';

function page(jsonLd: string): ReturnType<typeof parse> {
  return parse(`<html><head><script type="application/ld+json">${jsonLd}</script></head><body></body></html>`);
}

describe('extractJsonLd', () => {
  it('extracts a plain Product with a single Offer', () => {
    const root = page(JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Mechanical Keyboard',
      offers: { '@type': 'Offer', price: '129.99', priceCurrency: 'USD', availability: 'https://schema.org/InStock' },
    }));
    expect(extractJsonLd(root)).toEqual({ title: 'Mechanical Keyboard', price: 12999, currency: 'USD', inStock: true });
  });

  it('handles numeric prices, offer arrays, and @graph', () => {
    const root = page(JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebSite', name: 'Shop' },
        {
          '@type': 'Product',
          name: 'ゲーム機',
          offers: [{ '@type': 'Offer', price: 54978, priceCurrency: 'JPY', availability: 'https://schema.org/OutOfStock' }],
        },
      ],
    }));
    expect(extractJsonLd(root)).toEqual({ title: 'ゲーム機', price: 54978, currency: 'JPY', inStock: false });
  });

  it('uses lowPrice from AggregateOffer', () => {
    const root = page(JSON.stringify({
      '@type': 'Product',
      name: 'GPU',
      offers: { '@type': 'AggregateOffer', lowPrice: '699.00', priceCurrency: 'EUR' },
    }));
    expect(extractJsonLd(root)).toEqual({ title: 'GPU', price: 69900, currency: 'EUR' });
  });

  it('tolerates broken JSON and non-product blocks', () => {
    const root = parse(`<html><head>
      <script type="application/ld+json">{not json</script>
      <script type="application/ld+json">{"@type":"BreadcrumbList"}</script>
    </head></html>`);
    expect(extractJsonLd(root)).toEqual({});
  });

  it('accepts @type arrays containing Product', () => {
    const root = page(JSON.stringify({
      '@type': ['Product', 'IndividualProduct'],
      name: 'Sneaker',
      offers: { price: '89.99', priceCurrency: 'GBP' },
    }));
    expect(extractJsonLd(root)).toEqual({ title: 'Sneaker', price: 8999, currency: 'GBP' });
  });
});
