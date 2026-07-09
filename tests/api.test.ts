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

  it('rejects a valid username with the wrong password on protected routes', async () => {
    const bad = { Authorization: `Basic ${btoa('test-user:wrong')}` };
    const res = await app.request('/api/products', { headers: bad }, env);
    expect(res.status).toBe(401);
  });

  it('read endpoints require credentials too (whole app is private)', async () => {
    expect((await get('/api/products', false)).status).toBe(401);
    expect((await get('/api/products/1/snapshots', false)).status).toBe(401);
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

  it('check-now records a snapshot and returns it', async () => {
    const p = await insertProduct(env.DB, 'Cam', 'https://shop.example/now');
    fetchMock.get('https://shop.example').intercept({ path: '/now' }).reply(200, HTML);
    const res = await app.request(`/api/products/${p.id}/check`, { method: 'POST', headers: AUTH }, env);
    expect(res.status).toBe(200);
    expect((await res.json<Snapshot>()).status).toBe('ok');
  });
});
