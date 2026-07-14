import { Hono } from 'hono';
import { adminOnly } from './auth';
import { checkProduct } from './checker';
import {
  countProducts,
  deleteProduct,
  getProduct,
  getSetting,
  insertProduct,
  listProductsWithLatest,
  listSnapshots,
  putSetting,
  setProductActive,
  setProductTarget,
} from './db';
import { extract } from './extract';
import { fetchPage } from './fetcher';
import { normalizeCurrency } from './money';
import { DEFAULT_SCHEDULE, isValidSchedule } from './schedule';
import type { Env, Schedule } from './types';

export const api = new Hono<{ Bindings: Env }>();

// Every product costs one outbound fetch per cron tick; the cap keeps the
// free-tier budget honest. Paused products hold a slot — delete to free one.
export const MAX_PRODUCTS = 20;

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

/**
 * Validate an optional price-drop target from a request body.
 * Returns { price, currency } (both null = clear / not set), or an error string.
 */
function parseTarget(body: Record<string, unknown>): { price: number | null; currency: string | null } | string {
  const raw = body.target_price;
  if (raw === undefined || raw === null) return { price: null, currency: null };
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw <= 0) {
    return 'target_price must be a positive integer in minor units';
  }
  const currency = normalizeCurrency(typeof body.target_currency === 'string' ? body.target_currency : undefined);
  if (!currency) return 'target_currency (ISO 4217) is required with target_price';
  return { price: raw, currency };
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

// Reads (GET) are public so the dashboard works in read-only guest mode.
// Everything that changes state or triggers work — including "check now" and
// "test check", which make the server fetch URLs and spend the free-tier
// check budget — requires the admin credentials.
api.use('*', (c, next) => (c.req.method === 'GET' ? next() : adminOnly(c, next)));

api.get('/products', async (c) => c.json(await listProductsWithLatest(c.env.DB)));

api.post('/products', async (c) => {
  const body = await jsonBody(c.req.raw);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || !isHttpUrl(body.url)) {
    return c.json({ error: 'name and a valid http(s) url are required' }, 400);
  }
  if ((await countProducts(c.env.DB)) >= MAX_PRODUCTS) {
    return c.json(
      { error: `product limit reached (${MAX_PRODUCTS}) — delete one to add another` },
      409,
    );
  }
  const target = parseTarget(body);
  if (typeof target === 'string') return c.json({ error: target }, 400);
  return c.json(await insertProduct(c.env.DB, name, body.url, target.price, target.currency), 201);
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
  const hasActive = body.active !== undefined;
  const hasTarget = 'target_price' in body;
  if (!hasActive && !hasTarget) {
    return c.json({ error: 'nothing to update: send active and/or target_price' }, 400);
  }
  if (hasActive && typeof body.active !== 'boolean') {
    return c.json({ error: 'active must be a boolean' }, 400);
  }
  if (hasTarget) {
    const target = parseTarget(body);
    if (typeof target === 'string') return c.json({ error: target }, 400);
    await setProductTarget(c.env.DB, id, target.price, target.currency);
  }
  if (hasActive) await setProductActive(c.env.DB, id, body.active as boolean);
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
  return c.json(await checkProduct(c.env, product, { manual: true }));
});

api.get('/schedule', async (c) =>
  c.json((await getSetting<Schedule>(c.env.DB, 'schedule')) ?? DEFAULT_SCHEDULE));

api.put('/schedule', async (c) => {
  const body = await jsonBody(c.req.raw);
  if (!isValidSchedule(body)) {
    return c.json(
      { error: 'invalid schedule: intervalMinutes must be a multiple of 15 (15–1440), start/end must be HH:MM, days a non-empty set of 0–6' },
      400,
    );
  }
  const schedule: Schedule = {
    intervalMinutes: body.intervalMinutes,
    start: body.start,
    end: body.end,
    days: [...body.days].sort((a, b) => a - b),
  };
  await putSetting(c.env.DB, 'schedule', schedule);
  return c.json(schedule);
});

api.post('/test-check', async (c) => {
  const body = await jsonBody(c.req.raw);
  if (!isHttpUrl(body.url)) return c.json({ error: 'a valid http(s) url is required' }, 400);
  const fetched = await fetchPage(body.url);
  if (!fetched.ok) return c.json({ fetched: false, error: fetched.error });
  return c.json({ fetched: true, result: extract(fetched.html, body.url) });
});
