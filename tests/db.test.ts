import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import {
  countConsecutiveFailures,
  deleteProduct,
  getLatestOkSnapshot,
  getProduct,
  insertProduct,
  insertSnapshot,
  listActiveProducts,
  listProductsWithLatest,
  listSnapshots,
  setProductActive,
} from '../src/db';
import type { NewSnapshot } from '../src/types';

function snap(productId: number, overrides: Partial<NewSnapshot> = {}): NewSnapshot {
  return {
    product_id: productId,
    price: 1999,
    currency: 'USD',
    in_stock: 1,
    status: 'ok',
    extraction_method: 'json-ld',
    error_message: null,
    ...overrides,
  };
}

describe('products', () => {
  it('inserts and reads back a product', async () => {
    const p = await insertProduct(env.DB, 'PS5', 'https://shop.example/ps5');
    expect(p.id).toBeGreaterThan(0);
    expect(p.name).toBe('PS5');
    expect(p.active).toBe(1);
    expect(await getProduct(env.DB, p.id)).toEqual(p);
  });

  it('lists only active products', async () => {
    const a = await insertProduct(env.DB, 'A', 'https://a.example');
    const b = await insertProduct(env.DB, 'B', 'https://b.example');
    await setProductActive(env.DB, b.id, false);
    const active = await listActiveProducts(env.DB);
    expect(active.map((p) => p.id)).toEqual([a.id]);
  });

  it('deletes a product and its snapshots', async () => {
    const p = await insertProduct(env.DB, 'A', 'https://a.example');
    await insertSnapshot(env.DB, snap(p.id));
    await deleteProduct(env.DB, p.id);
    expect(await getProduct(env.DB, p.id)).toBeNull();
    expect(await listSnapshots(env.DB, p.id, 10)).toEqual([]);
  });
});

describe('snapshots', () => {
  it('inserts a snapshot with nullable fields', async () => {
    const p = await insertProduct(env.DB, 'A', 'https://a.example');
    const s = await insertSnapshot(env.DB, snap(p.id, { price: null, currency: null, in_stock: null, status: 'no_data', extraction_method: null }));
    expect(s.id).toBeGreaterThan(0);
    expect(s.price).toBeNull();
    expect(s.status).toBe('no_data');
    expect(s.checked_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  });

  it('lists snapshots newest first with limit', async () => {
    const p = await insertProduct(env.DB, 'A', 'https://a.example');
    const s1 = await insertSnapshot(env.DB, snap(p.id, { price: 100 }));
    const s2 = await insertSnapshot(env.DB, snap(p.id, { price: 200 }));
    const s3 = await insertSnapshot(env.DB, snap(p.id, { price: 300 }));
    const rows = await listSnapshots(env.DB, p.id, 2);
    expect(rows.map((r) => r.id)).toEqual([s3.id, s2.id]);
    expect(s1.price).toBe(100);
  });

  it('getLatestOkSnapshot skips non-ok rows', async () => {
    const p = await insertProduct(env.DB, 'A', 'https://a.example');
    const okSnap = await insertSnapshot(env.DB, snap(p.id, { price: 100 }));
    await insertSnapshot(env.DB, snap(p.id, { price: null, currency: null, in_stock: null, status: 'fetch_error', extraction_method: null, error_message: 'HTTP 500' }));
    const latest = await getLatestOkSnapshot(env.DB, p.id);
    expect(latest?.id).toBe(okSnap.id);
  });

  it('getLatestOkSnapshot returns null when there are none', async () => {
    const p = await insertProduct(env.DB, 'A', 'https://a.example');
    expect(await getLatestOkSnapshot(env.DB, p.id)).toBeNull();
  });

  it('counts consecutive failures from the latest snapshot', async () => {
    const p = await insertProduct(env.DB, 'A', 'https://a.example');
    expect(await countConsecutiveFailures(env.DB, p.id)).toBe(0);
    await insertSnapshot(env.DB, snap(p.id)); // ok
    await insertSnapshot(env.DB, snap(p.id, { status: 'fetch_error' }));
    await insertSnapshot(env.DB, snap(p.id, { status: 'no_data' }));
    expect(await countConsecutiveFailures(env.DB, p.id)).toBe(2);
    await insertSnapshot(env.DB, snap(p.id)); // ok resets
    expect(await countConsecutiveFailures(env.DB, p.id)).toBe(0);
  });
});

describe('listProductsWithLatest', () => {
  it('joins each product with its latest snapshot, null when unchecked', async () => {
    const a = await insertProduct(env.DB, 'A', 'https://a.example');
    const b = await insertProduct(env.DB, 'B', 'https://b.example');
    await insertSnapshot(env.DB, snap(a.id, { price: 100 }));
    await insertSnapshot(env.DB, snap(a.id, { price: 250, in_stock: 0 }));
    const rows = await listProductsWithLatest(env.DB);
    const rowA = rows.find((r) => r.id === a.id);
    const rowB = rows.find((r) => r.id === b.id);
    expect(rowA?.price).toBe(250);
    expect(rowA?.in_stock).toBe(0);
    expect(rowB?.price).toBeNull();
    expect(rowB?.status).toBeNull();
  });
});
