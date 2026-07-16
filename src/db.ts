import type { NewSnapshot, Product, ProductWithLatest, Snapshot } from './types';

/** Read a JSON value from the settings table; null if the key is absent. */
export async function getSetting<T>(db: D1Database, key: string): Promise<T | null> {
  const row = await db.prepare('SELECT value FROM settings WHERE key = ?').bind(key).first<{ value: string }>();
  if (!row) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

export async function putSetting(db: D1Database, key: string, value: unknown): Promise<void> {
  await db
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind(key, JSON.stringify(value))
    .run();
}

export async function insertProduct(
  db: D1Database,
  name: string,
  url: string,
  targetPrice: number | null = null,
  targetCurrency: string | null = null,
): Promise<Product> {
  const row = await db
    .prepare('INSERT INTO products (name, url, target_price, target_currency) VALUES (?, ?, ?, ?) RETURNING *')
    .bind(name, url, targetPrice, targetCurrency)
    .first<Product>();
  if (!row) throw new Error('product insert returned no row');
  return row;
}

export async function countProducts(db: D1Database): Promise<number> {
  const row = await db.prepare('SELECT COUNT(*) AS n FROM products').first<{ n: number }>();
  return row?.n ?? 0;
}

export async function listActiveProducts(db: D1Database): Promise<Product[]> {
  const { results } = await db
    .prepare('SELECT * FROM products WHERE active = 1 ORDER BY id')
    .all<Product>();
  return results;
}

export async function listProductsWithLatest(db: D1Database): Promise<ProductWithLatest[]> {
  const { results } = await db
    .prepare(
      `SELECT p.*, s.price, s.currency, s.in_stock, s.status, s.checked_at
       FROM products p
       LEFT JOIN snapshots s ON s.id = (
         SELECT id FROM snapshots WHERE product_id = p.id ORDER BY id DESC LIMIT 1
       )
       ORDER BY p.id`,
    )
    .all<ProductWithLatest>();
  return results;
}

export async function getProduct(db: D1Database, id: number): Promise<Product | null> {
  return db.prepare('SELECT * FROM products WHERE id = ?').bind(id).first<Product>();
}

export async function deleteProduct(db: D1Database, id: number): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM snapshots WHERE product_id = ?').bind(id),
    db.prepare('DELETE FROM products WHERE id = ?').bind(id),
  ]);
}

export async function setProductActive(db: D1Database, id: number, active: boolean): Promise<void> {
  await db.prepare('UPDATE products SET active = ? WHERE id = ?').bind(active ? 1 : 0, id).run();
}

/** Set (or clear, with nulls) the price-drop target. Clearing also resets the reminder clock. */
export async function setProductTarget(
  db: D1Database,
  id: number,
  targetPrice: number | null,
  targetCurrency: string | null,
): Promise<void> {
  await db
    .prepare(
      'UPDATE products SET target_price = ?, target_currency = ?, price_notified_at = NULL WHERE id = ?',
    )
    .bind(targetPrice, targetCurrency, id)
    .run();
}

/** Record when an alert kind was last sent (powers the once-per-24h reminders). */
export async function markNotified(
  db: D1Database,
  id: number,
  kind: 'stock' | 'price',
  at: string,
): Promise<void> {
  const column = kind === 'stock' ? 'stock_notified_at' : 'price_notified_at';
  await db.prepare(`UPDATE products SET ${column} = ? WHERE id = ?`).bind(at, id).run();
}

export async function insertSnapshot(db: D1Database, s: NewSnapshot): Promise<Snapshot> {
  const row = await db
    .prepare(
      `INSERT INTO snapshots (product_id, price, currency, in_stock, status, extraction_method, error_message)
       VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *`,
    )
    .bind(s.product_id, s.price, s.currency, s.in_stock, s.status, s.extraction_method, s.error_message)
    .first<Snapshot>();
  if (!row) throw new Error('snapshot insert returned no row');
  return row;
}

export async function getLatestOkSnapshot(db: D1Database, productId: number): Promise<Snapshot | null> {
  return db
    .prepare(`SELECT * FROM snapshots WHERE product_id = ? AND status = 'ok' ORDER BY id DESC LIMIT 1`)
    .bind(productId)
    .first<Snapshot>();
}

export async function listSnapshots(db: D1Database, productId: number, limit: number): Promise<Snapshot[]> {
  const { results } = await db
    .prepare('SELECT * FROM snapshots WHERE product_id = ? ORDER BY id DESC LIMIT ?')
    .bind(productId, limit)
    .all<Snapshot>();
  return results;
}

/** Consecutive non-ok snapshots counting back from the latest one (capped at 4). */
export async function countConsecutiveFailures(db: D1Database, productId: number): Promise<number> {
  const { results } = await db
    .prepare('SELECT status FROM snapshots WHERE product_id = ? ORDER BY id DESC LIMIT 4')
    .bind(productId)
    .all<{ status: string }>();
  let count = 0;
  for (const row of results) {
    if (row.status === 'ok') break;
    count++;
  }
  return count;
}
