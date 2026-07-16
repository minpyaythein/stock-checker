import { env, fetchMock } from 'cloudflare:test';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { checkProduct, runAllChecks } from '../src/checker';
import { getProduct, insertProduct, insertSnapshot, listSnapshots, setProductActive } from '../src/db';

const CHANNEL_PATHS = {
  stock: '/api/webhooks/1/stock',
  price: '/api/webhooks/2/price',
  error: '/api/webhooks/3/error',
} as const;

function interceptWebhook(channel: keyof typeof CHANNEL_PATHS, match: string) {
  fetchMock
    .get('https://discord.test')
    .intercept({
      method: 'POST',
      path: CHANNEL_PATHS[channel],
      body: (body) => JSON.parse(String(body)).content.includes(match),
    })
    .reply(204);
}

const IN_STOCK_HTML = `<html><head><script type="application/ld+json">
{"@type":"Product","name":"PS5","offers":{"price":"499.99","priceCurrency":"USD","availability":"https://schema.org/InStock"}}
</script></head><body></body></html>`;

beforeAll(() => {
  fetchMock.activate();
  fetchMock.disableNetConnect();
});
afterEach(() => fetchMock.assertNoPendingInterceptors());

describe('checkProduct', () => {
  it('records an ok snapshot with extracted data', async () => {
    const p = await insertProduct(env.DB, 'PS5', 'https://shop.example/ps5');
    fetchMock.get('https://shop.example').intercept({ path: '/ps5' }).reply(200, IN_STOCK_HTML);
    interceptWebhook('stock', 'in stock'); // first sighting in stock -> alert
    const s = await checkProduct(env, p);
    expect(s).toMatchObject({
      product_id: p.id,
      price: 49999,
      currency: 'USD',
      in_stock: 1,
      status: 'ok',
      extraction_method: 'json-ld',
    });
  });

  it('records fetch_error with the message on network failure', async () => {
    const p = await insertProduct(env.DB, 'X', 'https://shop.example/x');
    fetchMock.get('https://shop.example').intercept({ path: '/x' }).reply(503, 'maintenance');
    const s = await checkProduct(env, p);
    expect(s).toMatchObject({ status: 'fetch_error', error_message: 'HTTP 503', price: null, in_stock: null });
  });

  it('records no_data when the page has no product signals', async () => {
    const p = await insertProduct(env.DB, 'X', 'https://shop.example/blank');
    fetchMock.get('https://shop.example').intercept({ path: '/blank' }).reply(200, '<html><body><p>hi</p></body></html>');
    const s = await checkProduct(env, p);
    expect(s.status).toBe('no_data');
  });

  it('sends a Discord in-stock alert when stock flips and stamps the reminder clock', async () => {
    const p = await insertProduct(env.DB, 'PS5', 'https://shop.example/restock');
    await insertSnapshot(env.DB, {
      product_id: p.id, price: 49999, currency: 'USD', in_stock: 0,
      status: 'ok', extraction_method: 'json-ld', error_message: null,
    });
    fetchMock.get('https://shop.example').intercept({ path: '/restock' }).reply(200, IN_STOCK_HTML);
    interceptWebhook('stock', 'in stock');
    await checkProduct(env, p);
    // afterEach assertNoPendingInterceptors proves the webhook was called
    expect((await getProduct(env.DB, p.id))?.stock_notified_at).not.toBeNull();
  });

  it('stays quiet on cron while in stock and recently notified — but a manual check pings', async () => {
    const p = await insertProduct(env.DB, 'PS5', 'https://shop.example/quiet');
    await insertSnapshot(env.DB, {
      product_id: p.id, price: 49999, currency: 'USD', in_stock: 1,
      status: 'ok', extraction_method: 'json-ld', error_message: null,
    });

    // Cron tick, notified moments ago -> no webhook interceptor needed.
    const justNotified = { ...p, stock_notified_at: new Date().toISOString() };
    fetchMock.get('https://shop.example').intercept({ path: '/quiet' }).reply(200, IN_STOCK_HTML);
    await checkProduct(env, justNotified);

    // Manual check right after -> always pings.
    fetchMock.get('https://shop.example').intercept({ path: '/quiet' }).reply(200, IN_STOCK_HTML);
    interceptWebhook('stock', 'in stock');
    await checkProduct(env, justNotified, { manual: true });
  });

  it('sends a price-drop alert only against the user target and stamps its clock', async () => {
    const p = await insertProduct(env.DB, 'PS5', 'https://shop.example/target', 55000, 'USD');
    await insertSnapshot(env.DB, {
      product_id: p.id, price: 59999, currency: 'USD', in_stock: 1,
      status: 'ok', extraction_method: 'json-ld', error_message: null,
    });
    // Fresh in-stock ping suppressed; price 49999 crosses below the 55000 target.
    const recentlyStockNotified = { ...p, stock_notified_at: new Date().toISOString() };
    fetchMock.get('https://shop.example').intercept({ path: '/target' }).reply(200, IN_STOCK_HTML);
    interceptWebhook('price', 'below your target');
    await checkProduct(env, recentlyStockNotified);
    expect((await getProduct(env.DB, p.id))?.price_notified_at).not.toBeNull();
  });
});

describe('runAllChecks', () => {
  it('checks active products only and survives individual failures', async () => {
    const a = await insertProduct(env.DB, 'A', 'https://shop.example/a');
    const b = await insertProduct(env.DB, 'B', 'https://shop.example/b');
    const c = await insertProduct(env.DB, 'C', 'https://shop.example/c');
    await setProductActive(env.DB, c.id, false);
    fetchMock.get('https://shop.example').intercept({ path: '/a' }).reply(500, '');
    fetchMock.get('https://shop.example').intercept({ path: '/b' }).reply(200, IN_STOCK_HTML);
    interceptWebhook('stock', 'in stock'); // B is newly seen in stock
    await runAllChecks(env);
    expect((await listSnapshots(env.DB, a.id, 10))[0]?.status).toBe('fetch_error');
    expect((await listSnapshots(env.DB, b.id, 10))[0]?.status).toBe('ok');
    expect(await listSnapshots(env.DB, c.id, 10)).toEqual([]);
  });
});
