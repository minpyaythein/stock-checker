import { Hono } from 'hono';
import { adminOnly } from './auth';
import { checkProduct } from './checker';
import {
  deleteProduct,
  getProduct,
  insertProduct,
  listProductsWithLatest,
  listSnapshots,
  setProductActive,
} from './db';
import { extract } from './extract';
import { fetchPage } from './fetcher';
import type { Env } from './types';

export const api = new Hono<{ Bindings: Env }>();

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

async function jsonBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

api.post('/login', async (c) => {
  const { username, password } = await jsonBody(c.req.raw);
  if (
    typeof username !== 'string' ||
    username !== c.env.ADMIN_USERNAME ||
    typeof password !== 'string' ||
    password !== c.env.ADMIN_PASSWORD
  ) {
    return c.json({ error: 'unauthorized' }, 401);
  }
  return c.json({ ok: true });
});

// Everything below /login requires the admin password. Reads are gated too:
// the whole app is private, so only an authenticated operator sees products.
api.use('*', adminOnly);

api.get('/products', async (c) => c.json(await listProductsWithLatest(c.env.DB)));

api.post('/products', async (c) => {
  const body = await jsonBody(c.req.raw);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || !isHttpUrl(body.url)) {
    return c.json({ error: 'name and a valid http(s) url are required' }, 400);
  }
  return c.json(await insertProduct(c.env.DB, name, body.url), 201);
});

api.delete('/products/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!(await getProduct(c.env.DB, id))) return c.json({ error: 'not found' }, 404);
  await deleteProduct(c.env.DB, id);
  return c.json({ ok: true });
});

api.patch('/products/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!(await getProduct(c.env.DB, id))) return c.json({ error: 'not found' }, 404);
  const body = await jsonBody(c.req.raw);
  if (typeof body.active !== 'boolean') return c.json({ error: 'active must be a boolean' }, 400);
  await setProductActive(c.env.DB, id, body.active);
  return c.json({ ok: true });
});

api.get('/products/:id/snapshots', async (c) => {
  const id = Number(c.req.param('id'));
  const limit = Math.min(Math.max(Number(c.req.query('limit') ?? 200) || 200, 1), 1000);
  return c.json(await listSnapshots(c.env.DB, id, limit));
});

api.post('/products/:id/check', async (c) => {
  const id = Number(c.req.param('id'));
  const product = await getProduct(c.env.DB, id);
  if (!product) return c.json({ error: 'not found' }, 404);
  return c.json(await checkProduct(c.env, product));
});

api.post('/test-check', async (c) => {
  const body = await jsonBody(c.req.raw);
  if (!isHttpUrl(body.url)) return c.json({ error: 'a valid http(s) url is required' }, 400);
  const fetched = await fetchPage(body.url);
  if (!fetched.ok) return c.json({ fetched: false, error: fetched.error });
  return c.json({ fetched: true, result: extract(fetched.html, body.url) });
});
