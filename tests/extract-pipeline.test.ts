import { describe, expect, it } from 'vitest';
import { extract } from '../src/extract';

const URL = 'https://shop.example/item';

const jsonld = `<!DOCTYPE html>
<html>
<head>
  <title>MegaShop — Quantum Headphones</title>
  <meta property="og:title" content="Quantum Headphones (OG)" />
  <script type="application/ld+json">
  {
    "@context": "https://schema.org",
    "@type": "Product",
    "name": "Quantum Headphones",
    "offers": { "@type": "Offer", "price": "199.00", "priceCurrency": "USD", "availability": "https://schema.org/InStock" }
  }
  </script>
</head>
<body>
  <h1>Quantum Headphones</h1>
  <div class="price">$249.00 (was)</div>
  <button>Add to cart</button>
</body>
</html>`;

const meta = `<!DOCTYPE html>
<html>
<head>
  <title>ShopX</title>
  <meta property="og:title" content="Trail Running Shoes" />
  <meta property="product:price:amount" content="89.95" />
  <meta property="product:price:currency" content="EUR" />
  <meta property="product:availability" content="out of stock" />
</head>
<body><h1>Trail Running Shoes</h1></body>
</html>`;

const microdata = `<!DOCTYPE html>
<html>
<head><title>Parts Store</title></head>
<body>
  <div itemscope itemtype="https://schema.org/Product">
    <span itemprop="name">Brake Pads</span>
    <span itemprop="price" content="34.50">$34.50</span>
    <meta itemprop="priceCurrency" content="USD" />
    <link itemprop="availability" href="https://schema.org/InStock" />
  </div>
</body>
</html>`;

const heuristicsJa = `<!DOCTYPE html>
<html>
<head><title>家電ショップ — ドライヤー</title></head>
<body>
  <h1>ドライヤー</h1>
  <div class="item-price">価格: ¥8,980（税込）</div>
  <p class="stock-status">在庫あり</p>
  <button>カートに入れる</button>
</body>
</html>`;

const none = `<!DOCTYPE html>
<html>
<head><title>About Us</title></head>
<body><p>We are a company that makes things.</p></body>
</html>`;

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
