import { env, fetchMock } from 'cloudflare:test';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { insertProduct, insertSnapshot } from '../src/db';
import type { Product, Snapshot } from '../src/types';

const AUTH = { Authorization: `Basic ${btoa('test-user:test-password')}` };
const JSON_HEADERS = { 'Content-Type': 'application/json' };

function post(path: string, body: unknown, auth = true) {
  return app.request(
    path,
    { method: 'POST', headers: auth ? { ...AUTH, ...JSON_HEADERS } : JSON_HEADERS, body: JSON.stringify(body) },
    env,
  );
}

function get(path: string, auth = true) {
  return app.request(path, auth ? { headers: AUTH } : {}, env);
}

beforeAll(() => {
  fetchMock.activate();
  fetchMock.disableNetConnect();
});
afterEach(() => fetchMock.assertNoPendingInterceptors());

describe('auth', () => {
  it('login accepts the right username + password and rejects wrong ones', async () => {
    expect((await post('/api/login', { username: 'test-user', password: 'test-password' }, false)).status).toBe(200);
    expect((await post('/api/login', { username: 'test-user', password: 'nope' }, false)).status).toBe(401);
    expect((await post('/api/login', { username: 'wrong', password: 'test-password' }, false)).status).toBe(401);
    expect((await post('/api/login', { password: 'test-password' }, false)).status).toBe(401);
  });

  it('write endpoints require valid credentials', async () => {
    expect((await post('/api/products', { name: 'X', url: 'https://a.example' }, false)).status).toBe(401);
    const res = await app.request('/api/products/1', { method: 'DELETE' }, env);
    expect(res.status).toBe(401);
  });

  it('rejects a valid username with the wrong password on write routes', async () => {
    const bad = { Authorization: `Basic ${btoa('test-user:wrong')}`, ...JSON_HEADERS };
    const res = await app.request(
      '/api/products',
      { method: 'POST', headers: bad, body: JSON.stringify({ name: 'X', url: 'https://a.example' }) },
      env,
    );
    expect(res.status).toBe(401);
  });

  it('read endpoints are public (guest mode)', async () => {
    expect((await get('/api/products', false)).status).toBe(200);
    expect((await get('/api/products/1/snapshots', false)).status).toBe(200);
  });

  it('check triggers stay admin-only (they spend the check budget)', async () => {
    expect((await post('/api/products/1/check', {}, false)).status).toBe(401);
    expect((await post('/api/test-check', { url: 'https://a.example' }, false)).status).toBe(401);
  });

  it('health stays public for uptime checks', async () => {
    expect((await get('/api/health', false)).status).toBe(200);
  });
});

describe('products CRUD', () => {
  it('creates, lists, toggles, and deletes a product', async () => {
    const created = await post('/api/products', { name: 'PS5', url: 'https://shop.example/ps5' });
    expect(created.status).toBe(201);
    const product = await created.json<Product>();
    expect(product.name).toBe('PS5');

    const list = await get('/api/products');
    expect(list.status).toBe(200);
    expect((await list.json<Product[]>()).some((p) => p.id === product.id)).toBe(true);

    const patched = await app.request(
      `/api/products/${product.id}`,
      { method: 'PATCH', headers: { ...AUTH, ...JSON_HEADERS }, body: JSON.stringify({ active: false }) },
      env,
    );
    expect(patched.status).toBe(200);

    const deleted = await app.request(`/api/products/${product.id}`, { method: 'DELETE', headers: AUTH }, env);
    expect(deleted.status).toBe(200);
    const deletedAgain = await app.request(`/api/products/${product.id}`, { method: 'DELETE', headers: AUTH }, env);
    expect(deletedAgain.status).toBe(404);
  });

  it('rejects invalid bodies', async () => {
    expect((await post('/api/products', { name: '', url: 'https://a.example' })).status).toBe(400);
    expect((await post('/api/products', { name: 'X', url: 'ftp://a.example' })).status).toBe(400);
    expect((await post('/api/products', { name: 'X' })).status).toBe(400);
  });

  it('caps the watch list at 20 products; deleting frees a slot', async () => {
    for (let i = 1; i <= 20; i++) {
      await insertProduct(env.DB, `P${i}`, `https://shop.example/p${i}`);
    }

    const over = await post('/api/products', { name: 'P21', url: 'https://shop.example/p21' });
    expect(over.status).toBe(409);
    expect(((await over.json()) as { error: string }).error).toContain('20');

    const first = (await (await get('/api/products')).json()) as Product[];
    await app.request(`/api/products/${first[0].id}`, { method: 'DELETE', headers: AUTH }, env);

    const retry = await post('/api/products', { name: 'P21', url: 'https://shop.example/p21' });
    expect(retry.status).toBe(201);
  });
});

describe('snapshots endpoint', () => {
  it('returns history newest first', async () => {
    const p = await insertProduct(env.DB, 'A', 'https://a.example');
    await insertSnapshot(env.DB, { product_id: p.id, price: 100, currency: 'USD', in_stock: 1, status: 'ok', extraction_method: 'meta', error_message: null });
    await insertSnapshot(env.DB, { product_id: p.id, price: 200, currency: 'USD', in_stock: 1, status: 'ok', extraction_method: 'meta', error_message: null });
    const res = await get(`/api/products/${p.id}/snapshots?limit=5`);
    expect(res.status).toBe(200);
    const rows = await res.json<Snapshot[]>();
    expect(rows.map((s) => s.price)).toEqual([200, 100]);
  });

  it('clamps negative ?limit to 1', async () => {
    const p = await insertProduct(env.DB, 'B', 'https://b.example');
    await insertSnapshot(env.DB, { product_id: p.id, price: 100, currency: 'USD', in_stock: 1, status: 'ok', extraction_method: 'meta', error_message: null });
    await insertSnapshot(env.DB, { product_id: p.id, price: 200, currency: 'USD', in_stock: 1, status: 'ok', extraction_method: 'meta', error_message: null });
    const res = await get(`/api/products/${p.id}/snapshots?limit=-1`);
    expect(res.status).toBe(200);
    const rows = await res.json<Snapshot[]>();
    expect(rows).toHaveLength(1);
  });
});

describe('test-check and check-now', () => {
  const HTML = `<html><head><script type="application/ld+json">
  {"@type":"Product","name":"Cam","offers":{"price":"49.00","priceCurrency":"USD","availability":"https://schema.org/InStock"}}
  </script></head></html>`;

  it('test-check previews extraction without saving', async () => {
    fetchMock.get('https://shop.example').intercept({ path: '/cam' }).reply(200, HTML);
    const res = await post('/api/test-check', { url: 'https://shop.example/cam' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      fetched: true,
      result: { title: 'Cam', price: 4900, currency: 'USD', inStock: true, methods: ['json-ld'] },
    });
  });

  it('test-check reports fetch failures', async () => {
    fetchMock.get('https://shop.example').intercept({ path: '/gone' }).reply(404, '');
    const res = await post('/api/test-check', { url: 'https://shop.example/gone' });
    expect(await res.json()).toEqual({ fetched: false, error: 'HTTP 404' });
  });

  it('check-now records a snapshot, returns it, and pings as a manual check', async () => {
    const p = await insertProduct(env.DB, 'Cam', 'https://shop.example/now');
    fetchMock.get('https://shop.example').intercept({ path: '/now' }).reply(200, HTML);
    fetchMock
      .get('https://discord.test')
      .intercept({
        method: 'POST',
        path: '/api/webhooks/1/stock',
        body: (body) => JSON.parse(String(body)).content.includes('in stock'),
      })
      .reply(204);
    const res = await app.request(`/api/products/${p.id}/check`, { method: 'POST', headers: AUTH }, env);
    expect(res.status).toBe(200);
    expect((await res.json<Snapshot>()).status).toBe('ok');
  });
});

describe('price-drop target', () => {
  it('accepts a target on create and returns it on the product', async () => {
    const res = await post('/api/products', {
      name: 'Cam', url: 'https://shop.example/cam', target_price: 4500, target_currency: 'usd',
    });
    expect(res.status).toBe(201);
    const p = await res.json<{ target_price: number; target_currency: string }>();
    expect(p.target_price).toBe(4500);
    expect(p.target_currency).toBe('USD'); // normalized
  });

  it('rejects a target without a valid currency or with a bad price', async () => {
    const base = { name: 'X', url: 'https://shop.example/x' };
    expect((await post('/api/products', { ...base, target_price: 4500 })).status).toBe(400);
    expect((await post('/api/products', { ...base, target_price: 4500, target_currency: 'yenz' })).status).toBe(400);
    expect((await post('/api/products', { ...base, target_price: -5, target_currency: 'USD' })).status).toBe(400);
    expect((await post('/api/products', { ...base, target_price: 49.99, target_currency: 'USD' })).status).toBe(400);
  });

  it('sets, updates, and clears the target via PATCH', async () => {
    const p = await insertProduct(env.DB, 'Cam', 'https://shop.example/cam');
    const patch = (body: unknown) =>
      app.request(`/api/products/${p.id}`, { method: 'PATCH', headers: { ...AUTH, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, env);

    expect((await patch({ target_price: 5000, target_currency: 'USD' })).status).toBe(200);
    let row = await (await get('/api/products')).json<{ id: number; target_price: number | null }[]>();
    expect(row.find((r) => r.id === p.id)?.target_price).toBe(5000);

    expect((await patch({ target_price: null })).status).toBe(200);
    row = await (await get('/api/products')).json<{ id: number; target_price: number | null }[]>();
    expect(row.find((r) => r.id === p.id)?.target_price).toBeNull();

    expect((await patch({})).status).toBe(400); // nothing to update
  });
});

describe('schedule endpoints', () => {
  it('returns the default schedule before any is saved', async () => {
    const res = await get('/api/schedule');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      intervalMinutes: 30, start: '00:00', end: '24:00', days: [0, 1, 2, 3, 4, 5, 6],
    });
  });

  it('saves a valid schedule and returns it on the next GET', async () => {
    const schedule = { intervalMinutes: 180, start: '08:00', end: '22:00', days: [1, 2, 3, 4, 5] };
    const put = await app.request('/api/schedule', { method: 'PUT', headers: { ...AUTH, 'Content-Type': 'application/json' }, body: JSON.stringify(schedule) }, env);
    expect(put.status).toBe(200);
    expect(await (await get('/api/schedule')).json()).toEqual(schedule);
  });

  it('rejects invalid schedules', async () => {
    const put = (body: unknown) =>
      app.request('/api/schedule', { method: 'PUT', headers: { ...AUTH, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, env);
    expect((await put({ intervalMinutes: 10, start: '00:00', end: '24:00', days: [1] })).status).toBe(400);
    expect((await put({ intervalMinutes: 30, start: '0:00', end: '24:00', days: [1] })).status).toBe(400);
    expect((await put({ intervalMinutes: 30, start: '00:00', end: '24:00', days: [] })).status).toBe(400);
  });

  it('is readable by guests but only writable by the admin', async () => {
    expect((await get('/api/schedule', false)).status).toBe(200);
    const res = await app.request(
      '/api/schedule',
      {
        method: 'PUT',
        headers: JSON_HEADERS,
        body: JSON.stringify({ intervalMinutes: 30, start: '00:00', end: '24:00', days: [1] }),
      },
      env,
    );
    expect(res.status).toBe(401);
  });
});
