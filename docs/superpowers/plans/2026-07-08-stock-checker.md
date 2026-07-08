# Stock Checker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Cloudflare Worker that watches any product URL for stock/price changes every 30 minutes, with a React dashboard and Discord alerts, at $0/month hosting.

**Architecture:** One Hono app on a Cloudflare Worker serves a React/Vite dashboard as static assets plus a REST API; a Cron Trigger runs checks that fetch each product page, run a layered pure-function extractor (JSON-LD → meta → microdata → heuristics), append an immutable snapshot to D1, and compare snapshots to fire Discord webhook alerts.

**Tech Stack:** TypeScript (strict), Hono ^4, Cloudflare Workers + D1 + Cron Triggers, node-html-parser, React 18 + Vite (in `web/`), Vitest + @cloudflare/vitest-pool-workers.

**Spec:** `docs/superpowers/specs/2026-07-08-stock-checker-design.md` (approved 2026-07-08).

## Global Constraints

- Monthly hosting cost: **$0** — Cloudflare free tier only; no paid services, no AI calls in v1.
- Check cadence: **`*/30 * * * *`** cron, defined in `wrangler.toml`.
- Prices stored as **integer minor units** (cents/yen); currency is a separate ISO 4217 column.
- **`null` means unknown, never guessed** — across DB, API, and UI.
- **No per-site scrapers** — the generic extraction pipeline is the only extraction path.
- TypeScript `strict: true` everywhere; no `any` unless unavoidable.
- TDD: test first, watch it fail, implement, watch it pass, commit. Frequent small commits.
- End every commit message with the trailer: `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>` (on its own line after a blank line).
- Docs are updated **alongside** development: tasks include DEVELOPMENT_LOG.md steps; the final task refreshes README.md + README.ja.md (lockstep) and ARCHITECTURE.md.
- All commands run from the repo root: `stock-checker`.

## File Structure (target state)

```
stock-checker/
├── wrangler.toml              # Worker config: D1 binding, cron, assets (added Task 14)
├── package.json               # worker deps + scripts
├── tsconfig.json
├── vitest.config.ts           # @cloudflare/vitest-pool-workers config
├── migrations/
│   └── 0001_init.sql          # products + snapshots tables
├── src/
│   ├── index.ts               # Worker entry: fetch + scheduled handlers
│   ├── app.ts                 # Hono app, mounts /api
│   ├── api.ts                 # REST routes
│   ├── auth.ts                # admin bearer middleware
│   ├── types.ts               # Env + all domain types (single source of truth)
│   ├── db.ts                  # every D1 query lives here
│   ├── money.ts               # amountToMinor / parsePrice / formatPrice
│   ├── fetcher.ts             # fetchPage (network only, no parsing)
│   ├── alerts.ts              # decideAlerts pure function
│   ├── discord.ts             # alert formatting + webhook POST
│   ├── checker.ts             # checkProduct / runAllChecks orchestration
│   └── extract/
│       ├── index.ts           # extract() pipeline (parse once, merge strategies)
│       ├── availability.ts    # schema.org/OG availability → boolean|undefined
│       ├── jsonld.ts          # strategy 1
│       ├── meta.ts            # strategy 2
│       ├── microdata.ts       # strategy 3
│       └── heuristics.ts      # strategy 4
├── tests/
│   ├── env.d.ts               # cloudflare:test typings + ?raw imports
│   ├── apply-migrations.ts    # vitest setup file
│   ├── health.test.ts
│   ├── db.test.ts
│   ├── money.test.ts
│   ├── availability.test.ts
│   ├── extract-jsonld.test.ts
│   ├── extract-meta.test.ts
│   ├── extract-microdata.test.ts
│   ├── extract-heuristics.test.ts
│   ├── extract-pipeline.test.ts
│   ├── fetcher.test.ts
│   ├── alerts.test.ts
│   ├── discord.test.ts
│   ├── checker.test.ts
│   ├── api.test.ts
│   └── fixtures/              # synthetic product pages
│       ├── jsonld.html
│       ├── meta.html
│       ├── microdata.html
│       ├── heuristics-ja.html
│       └── none.html
└── web/                       # React dashboard (own package.json; Vite)
    ├── package.json
    ├── vite.config.ts
    ├── tsconfig.json
    ├── index.html
    └── src/
        ├── main.tsx
        ├── App.tsx            # hash routing + login state
        ├── api.ts             # typed fetch client, bearer auth
        ├── format.ts          # formatPrice / formatDate for the UI
        ├── styles.css
        └── components/
            ├── ProductList.tsx
            ├── AddProduct.tsx
            ├── ProductDetail.tsx
            ├── StockBadge.tsx
            ├── Sparkline.tsx
            └── PriceChart.tsx
```

Design deviations locked in here (each noted again in its task):
- Alert comparison uses the **latest previous `ok` snapshot** (not literally the previous row) so a transient `fetch_error` can't swallow a restock/price alert. Price alerts additionally require matching currency.
- The "lightweight chart lib" from the spec is a **zero-dependency inline SVG** chart/sparkline — lighter than any lib.
- `PreOrder`/`BackOrder` availability maps to **false** (not buyable right now).

---

### Task 1: Worker scaffold + test harness

**Files:**
- Create: `package.json`, `tsconfig.json`, `wrangler.toml`, `vitest.config.ts`
- Create: `src/types.ts`, `src/app.ts`, `src/index.ts`
- Create: `tests/env.d.ts`, `tests/apply-migrations.ts`, `tests/health.test.ts`
- Create: `migrations/` (empty dir for now; schema lands in Task 2)

**Interfaces:**
- Consumes: nothing (first task).
- Produces: `Env` interface and all domain types in `src/types.ts` (copied verbatim below — every later task imports from here); Hono `app` exported from `src/app.ts`; test harness where `env` from `cloudflare:test` has `DB`, `ADMIN_PASSWORD` (= `"test-password"`), `DISCORD_WEBHOOK_URL` (= `"https://discord.test/api/webhooks/1/test"`).

- [ ] **Step 1: Create config files**

`package.json`:
```json
{
  "name": "stock-checker",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "wrangler dev",
    "deploy": "wrangler deploy",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "hono": "^4.6.0",
    "node-html-parser": "^6.1.13"
  },
  "devDependencies": {
    "@cloudflare/vitest-pool-workers": "^0.8.19",
    "@cloudflare/workers-types": "^4.20250620.0",
    "typescript": "^5.5.0",
    "vitest": "~3.0.9",
    "wrangler": "^4.20.0"
  }
}
```

`tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "types": ["@cloudflare/workers-types", "@cloudflare/vitest-pool-workers"]
  },
  "include": ["src", "tests", "vitest.config.ts"]
}
```

`wrangler.toml` (no assets section yet — that arrives with the dashboard in Task 14; `database_id` gets its real value in Task 17):
```toml
name = "stock-checker"
main = "src/index.ts"
compatibility_date = "2026-06-01"

[triggers]
crons = ["*/30 * * * *"]

[[d1_databases]]
binding = "DB"
database_name = "stock-checker"
database_id = "local-placeholder"
migrations_dir = "migrations"
```
If `wrangler dev` later rejects the `compatibility_date` as newer than the installed runtime, lower it to the date wrangler suggests — do not change anything else.

`vitest.config.ts`:
```ts
import { defineWorkersConfig, readD1Migrations } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig(async () => {
  const migrations = await readD1Migrations('./migrations');
  return {
    test: {
      setupFiles: ['./tests/apply-migrations.ts'],
      poolOptions: {
        workers: {
          singleWorker: true,
          wrangler: { configPath: './wrangler.toml' },
          miniflare: {
            bindings: {
              TEST_MIGRATIONS: migrations,
              ADMIN_PASSWORD: 'test-password',
              DISCORD_WEBHOOK_URL: 'https://discord.test/api/webhooks/1/test',
            },
          },
        },
      },
    },
  };
});
```

`tests/env.d.ts`:
```ts
/// <reference types="vite/client" />

declare module 'cloudflare:test' {
  interface ProvidedEnv {
    DB: D1Database;
    ADMIN_PASSWORD: string;
    DISCORD_WEBHOOK_URL: string;
    TEST_MIGRATIONS: D1Migration[];
  }
}
```

`tests/apply-migrations.ts`:
```ts
import { applyD1Migrations, env } from 'cloudflare:test';

await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
```

`src/types.ts` — the single source of truth for domain types. Copy verbatim; later tasks import from here and MUST NOT redefine these:
```ts
export interface Env {
  DB: D1Database;
  ADMIN_PASSWORD: string;
  DISCORD_WEBHOOK_URL: string;
}

export type SnapshotStatus = 'ok' | 'no_data' | 'fetch_error';

export interface Product {
  id: number;
  name: string;
  url: string;
  active: number; // SQLite boolean: 0 | 1
  created_at: string; // ISO 8601 UTC
}

export interface Snapshot {
  id: number;
  product_id: number;
  checked_at: string; // ISO 8601 UTC
  price: number | null; // integer minor units; null = unknown
  currency: string | null; // ISO 4217; null = unknown
  in_stock: number | null; // 0 | 1 | null = unknown
  status: SnapshotStatus;
  extraction_method: string | null; // comma-joined strategy names, e.g. "json-ld,meta"
  error_message: string | null;
}

export type NewSnapshot = Omit<Snapshot, 'id' | 'checked_at'>;

export interface ProductWithLatest extends Product {
  price: number | null;
  currency: string | null;
  in_stock: number | null;
  status: SnapshotStatus | null; // null = never checked
  checked_at: string | null;
}

export interface ExtractionResult {
  title?: string;
  price?: number; // integer minor units
  currency?: string; // ISO 4217
  inStock?: boolean;
  methods: string[]; // strategies that contributed, in pipeline order
}

export type PartialExtraction = Omit<ExtractionResult, 'methods'>;
```

- [ ] **Step 2: Install dependencies**

Run: `mkdir -p migrations && npm install`
Expected: completes without errors; `package-lock.json` created. If a version range doesn't resolve (registry moved on), install the nearest current major and note it in the commit body.

- [ ] **Step 3: Write the failing health test**

`tests/health.test.ts`:
```ts
import { env } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app';

describe('health', () => {
  it('responds ok', async () => {
    const res = await app.request('/api/health', {}, env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npm test`
Expected: FAIL — cannot resolve `../src/app`.

- [ ] **Step 5: Implement app and worker entry**

`src/app.ts`:
```ts
import { Hono } from 'hono';
import type { Env } from './types';

export const app = new Hono<{ Bindings: Env }>();

app.get('/api/health', (c) => c.json({ ok: true }));
```

`src/index.ts`:
```ts
import { app } from './app';
import type { Env } from './types';

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<Env>;
```
(The `scheduled` handler is added in Task 12.)

- [ ] **Step 6: Run test to verify it passes**

Run: `npm test`
Expected: PASS (1 test). Also run `npx tsc --noEmit` — expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json tsconfig.json wrangler.toml vitest.config.ts src tests
git commit -m "feat: scaffold Cloudflare Worker with Hono and Workers test pool"
```

---

### Task 2: D1 schema + db module

**Files:**
- Create: `migrations/0001_init.sql`
- Create: `src/db.ts`
- Test: `tests/db.test.ts`
- Modify: `DEVELOPMENT_LOG.md` (append entry)

**Interfaces:**
- Consumes: types from `src/types.ts` (Task 1).
- Produces (exact signatures — later tasks call these):
  - `insertProduct(db: D1Database, name: string, url: string): Promise<Product>`
  - `listActiveProducts(db: D1Database): Promise<Product[]>`
  - `listProductsWithLatest(db: D1Database): Promise<ProductWithLatest[]>`
  - `getProduct(db: D1Database, id: number): Promise<Product | null>`
  - `deleteProduct(db: D1Database, id: number): Promise<void>`
  - `setProductActive(db: D1Database, id: number, active: boolean): Promise<void>`
  - `insertSnapshot(db: D1Database, s: NewSnapshot): Promise<Snapshot>`
  - `getLatestOkSnapshot(db: D1Database, productId: number): Promise<Snapshot | null>`
  - `listSnapshots(db: D1Database, productId: number, limit: number): Promise<Snapshot[]>` (newest first)
  - `countConsecutiveFailures(db: D1Database, productId: number): Promise<number>` (0–4, counts latest-first until an `ok`)

- [ ] **Step 1: Write the migration**

`migrations/0001_init.sql`:
```sql
CREATE TABLE products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id),
  checked_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  price INTEGER,
  currency TEXT,
  in_stock INTEGER,
  status TEXT NOT NULL CHECK (status IN ('ok', 'no_data', 'fetch_error')),
  extraction_method TEXT,
  error_message TEXT
);

CREATE INDEX idx_snapshots_product ON snapshots (product_id, id DESC);
```

- [ ] **Step 2: Write the failing tests**

`tests/db.test.ts`:
```ts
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
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `../src/db`.

- [ ] **Step 4: Implement `src/db.ts`**

```ts
import type { NewSnapshot, Product, ProductWithLatest, Snapshot } from './types';

export async function insertProduct(db: D1Database, name: string, url: string): Promise<Product> {
  const row = await db
    .prepare('INSERT INTO products (name, url) VALUES (?, ?) RETURNING *')
    .bind(name, url)
    .first<Product>();
  if (!row) throw new Error('product insert returned no row');
  return row;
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
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test`
Expected: PASS (all files). Also `npx tsc --noEmit` — no errors.

- [ ] **Step 6: Apply the migration to the local dev database**

Run: `npx wrangler d1 migrations apply stock-checker --local`
Expected: `0001_init.sql` applied. (Tests use their own in-memory D1 via the setup file; this step is for `wrangler dev`.)

- [ ] **Step 7: Update DEVELOPMENT_LOG.md and commit**

Append under a new `## Phase 1: Core engine (2026-07-08 → )` heading (create the heading now; later tasks append beneath it):
```markdown
## Phase 1: Core engine (2026-07-08 → )

### 1.1 Worker scaffold + D1 schema (2026-07-08)
- Scaffolded Hono worker with @cloudflare/vitest-pool-workers test harness (migrations auto-applied per test run).
- `migrations/0001_init.sql`: `products` + append-only `snapshots`; ISO-8601 UTC defaults via `strftime`.
- `src/db.ts` is the only file that touches D1; alert-relevant queries: `getLatestOkSnapshot`, `countConsecutiveFailures` (capped at 4 — the rules only need "exactly 3").
```

```bash
git add migrations src/db.ts tests/db.test.ts DEVELOPMENT_LOG.md
git commit -m "feat: add D1 schema and db module"
```

---

### Task 3: Money & availability utilities

**Files:**
- Create: `src/money.ts`, `src/extract/availability.ts`
- Test: `tests/money.test.ts`, `tests/availability.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces (exact signatures):
  - `minorUnitDigits(currency: string): number` — 0 for JPY/KRW, else 2
  - `amountToMinor(amount: string | number, currency?: string): { price: number; currency?: string } | null` — for structured values ("59.99", 12800, "$1,234.56"); unknown currency assumes 2 digits
  - `parsePrice(text: string): { price: number; currency: string } | null` — for free text; returns null unless a currency symbol/code is present
  - `formatPrice(minor: number, currency: string | null): string`
  - `mapAvailability(value: string | undefined | null): boolean | undefined` — schema.org URIs and OG-style words → true/false/unknown

- [ ] **Step 1: Write the failing tests**

`tests/money.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { amountToMinor, formatPrice, minorUnitDigits, parsePrice } from '../src/money';

describe('minorUnitDigits', () => {
  it('is 0 for JPY/KRW and 2 otherwise', () => {
    expect(minorUnitDigits('JPY')).toBe(0);
    expect(minorUnitDigits('KRW')).toBe(0);
    expect(minorUnitDigits('USD')).toBe(2);
    expect(minorUnitDigits('EUR')).toBe(2);
  });
});

describe('amountToMinor', () => {
  it('converts decimal strings with a currency', () => {
    expect(amountToMinor('59.99', 'USD')).toEqual({ price: 5999, currency: 'USD' });
  });
  it('handles zero-decimal currencies', () => {
    expect(amountToMinor('12800', 'JPY')).toEqual({ price: 12800, currency: 'JPY' });
  });
  it('accepts numbers, thousands separators, and symbols', () => {
    expect(amountToMinor(1234.5, 'USD')).toEqual({ price: 123450, currency: 'USD' });
    expect(amountToMinor('$1,234.56', 'USD')).toEqual({ price: 123456, currency: 'USD' });
  });
  it('assumes 2 digits when currency is unknown', () => {
    expect(amountToMinor('12.99', undefined)).toEqual({ price: 1299, currency: undefined });
  });
  it('returns null for garbage', () => {
    expect(amountToMinor('free!', 'USD')).toBeNull();
  });
});

describe('parsePrice (free text)', () => {
  it('parses symbol prices', () => {
    expect(parsePrice('Now only $49.99!')).toEqual({ price: 4999, currency: 'USD' });
    expect(parsePrice('価格: ¥12,800（税込）')).toEqual({ price: 12800, currency: 'JPY' });
    expect(parsePrice('12 800 円')).toEqual({ price: 12800, currency: 'JPY' });
  });
  it('parses currency codes', () => {
    expect(parsePrice('Price: 49.99 EUR')).toEqual({ price: 4999, currency: 'EUR' });
  });
  it('refuses text without a currency marker', () => {
    expect(parsePrice('Model 3080, item 12345')).toBeNull();
  });
  it('refuses text without a number', () => {
    expect(parsePrice('$ TBA')).toBeNull();
  });
});

describe('formatPrice', () => {
  it('formats known currencies', () => {
    expect(formatPrice(5999, 'USD')).toBe('$59.99');
    expect(formatPrice(12800, 'JPY')).toBe('¥12,800');
  });
  it('falls back to a bare number for unknown currency', () => {
    expect(formatPrice(1299, null)).toBe('12.99');
  });
});
```

`tests/availability.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { mapAvailability } from '../src/extract/availability';

describe('mapAvailability', () => {
  it('maps schema.org URIs', () => {
    expect(mapAvailability('https://schema.org/InStock')).toBe(true);
    expect(mapAvailability('http://schema.org/OutOfStock')).toBe(false);
    expect(mapAvailability('https://schema.org/SoldOut')).toBe(false);
    expect(mapAvailability('https://schema.org/LimitedAvailability')).toBe(true);
    expect(mapAvailability('https://schema.org/PreOrder')).toBe(false);
  });
  it('maps OG-style words case/space-insensitively', () => {
    expect(mapAvailability('instock')).toBe(true);
    expect(mapAvailability('In Stock')).toBe(true);
    expect(mapAvailability('out of stock')).toBe(false);
    expect(mapAvailability('oos')).toBe(false);
  });
  it('returns undefined for unknown or empty values', () => {
    expect(mapAvailability('https://schema.org/SomethingNew')).toBeUndefined();
    expect(mapAvailability('')).toBeUndefined();
    expect(mapAvailability(undefined)).toBeUndefined();
    expect(mapAvailability(null)).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `../src/money` and `../src/extract/availability`.

- [ ] **Step 3: Implement**

`src/money.ts`:
```ts
const ZERO_DECIMAL = new Set(['JPY', 'KRW']);

const SYMBOL_CURRENCIES: [RegExp, string][] = [
  [/[¥￥]|円/, 'JPY'],
  [/€/, 'EUR'],
  [/£/, 'GBP'],
  [/₩/, 'KRW'],
  [/\$/, 'USD'],
];

export function minorUnitDigits(currency: string): number {
  return ZERO_DECIMAL.has(currency.toUpperCase()) ? 0 : 2;
}

/** Convert a structured amount (JSON-LD/meta/microdata value) to integer minor units. */
export function amountToMinor(
  amount: string | number,
  currency?: string,
): { price: number; currency?: string } | null {
  const value = typeof amount === 'number' ? amount : parseFloat(amount.replace(/[^0-9.]/g, ''));
  if (!Number.isFinite(value)) return null;
  const digits = currency ? minorUnitDigits(currency) : 2;
  return { price: Math.round(value * 10 ** digits), currency };
}

/** Parse a price out of free text. Requires an explicit currency marker to avoid garbage numbers. */
export function parsePrice(text: string): { price: number; currency: string } | null {
  const code = text.match(/\b(USD|EUR|GBP|JPY|KRW)\b/i)?.[1]?.toUpperCase();
  const symbol = SYMBOL_CURRENCIES.find(([re]) => re.test(text))?.[1];
  const currency = code ?? symbol;
  if (!currency) return null;
  const num = text.replace(/[, ]/g, '').match(/\d+(?:\.\d+)?/)?.[0];
  if (!num) return null;
  return { price: Math.round(parseFloat(num) * 10 ** minorUnitDigits(currency)), currency };
}

export function formatPrice(minor: number, currency: string | null): string {
  if (!currency) return (minor / 100).toString();
  const digits = minorUnitDigits(currency);
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(minor / 10 ** digits);
}
```

`src/extract/availability.ts`:
```ts
const IN_VALUES = new Set(['instock', 'instoreonly', 'onlineonly', 'limitedavailability', 'available']);
const OUT_VALUES = new Set(['outofstock', 'soldout', 'discontinued', 'preorder', 'backorder', 'oos', 'unavailable']);

/**
 * Map a schema.org availability URI or an OG-style word to a stock flag.
 * PreOrder/BackOrder count as NOT in stock (not buyable right now).
 * Unknown values return undefined — never guess.
 */
export function mapAvailability(value: string | undefined | null): boolean | undefined {
  if (!value) return undefined;
  const v = value.toLowerCase().replace(/^https?:\/\/schema\.org\//, '').replace(/[\s_-]/g, '');
  if (IN_VALUES.has(v)) return true;
  if (OUT_VALUES.has(v)) return false;
  return undefined;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS. Note: if `formatPrice(12800, 'JPY')` fails on the exact string (workerd Intl variance), assert with `toContain('12,800')` instead and note it in the commit body.

- [ ] **Step 5: Commit**

```bash
git add src/money.ts src/extract/availability.ts tests/money.test.ts tests/availability.test.ts
git commit -m "feat: add money parsing/formatting and availability mapping"
```

---

### Task 4: JSON-LD extraction strategy

**Files:**
- Create: `src/extract/jsonld.ts`
- Test: `tests/extract-jsonld.test.ts`

**Interfaces:**
- Consumes: `amountToMinor` (Task 3), `mapAvailability` (Task 3), `PartialExtraction` (Task 1). `HTMLElement` type from `node-html-parser`.
- Produces: `extractJsonLd(root: HTMLElement): PartialExtraction` — all strategies share this `(root) => PartialExtraction` shape; Task 8's pipeline depends on it.

- [ ] **Step 1: Write the failing tests**

`tests/extract-jsonld.test.ts`:
```ts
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `../src/extract/jsonld`.

- [ ] **Step 3: Implement `src/extract/jsonld.ts`**

```ts
import type { HTMLElement } from 'node-html-parser';
import { amountToMinor } from '../money';
import type { PartialExtraction } from '../types';
import { mapAvailability } from './availability';

type JsonObject = Record<string, unknown>;

export function extractJsonLd(root: HTMLElement): PartialExtraction {
  for (const script of root.querySelectorAll('script')) {
    if ((script.getAttribute('type') ?? '').toLowerCase() !== 'application/ld+json') continue;
    let data: unknown;
    try {
      data = JSON.parse(script.text);
    } catch {
      continue;
    }
    for (const node of flatten(data)) {
      if (!isProduct(node)) continue;
      const result = productToResult(node);
      if (Object.keys(result).length > 0) return result;
    }
  }
  return {};
}

function flatten(data: unknown): JsonObject[] {
  if (Array.isArray(data)) return data.flatMap(flatten);
  if (data && typeof data === 'object') {
    const obj = data as JsonObject;
    const graph = obj['@graph'];
    return [obj, ...(Array.isArray(graph) ? graph.flatMap(flatten) : [])];
  }
  return [];
}

function isProduct(node: JsonObject): boolean {
  const type = node['@type'];
  if (typeof type === 'string') return type === 'Product';
  if (Array.isArray(type)) return type.includes('Product');
  return false;
}

function firstOffer(offers: unknown): JsonObject | undefined {
  if (Array.isArray(offers)) return offers.find((o): o is JsonObject => !!o && typeof o === 'object');
  if (offers && typeof offers === 'object') return offers as JsonObject;
  return undefined;
}

function productToResult(node: JsonObject): PartialExtraction {
  const result: PartialExtraction = {};
  if (typeof node.name === 'string' && node.name.trim()) result.title = node.name.trim();
  const offer = firstOffer(node.offers);
  if (offer) {
    const currency = typeof offer.priceCurrency === 'string' ? offer.priceCurrency.toUpperCase() : undefined;
    const raw = offer.price ?? offer.lowPrice;
    if (typeof raw === 'string' || typeof raw === 'number') {
      const parsed = amountToMinor(raw, currency);
      if (parsed) {
        result.price = parsed.price;
        if (parsed.currency) result.currency = parsed.currency;
      }
    }
    const inStock = mapAvailability(typeof offer.availability === 'string' ? offer.availability : undefined);
    if (inStock !== undefined) result.inStock = inStock;
  }
  return result;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/extract/jsonld.ts tests/extract-jsonld.test.ts
git commit -m "feat: add JSON-LD extraction strategy"
```

---

### Task 5: Meta/OpenGraph extraction strategy

**Files:**
- Create: `src/extract/meta.ts`
- Test: `tests/extract-meta.test.ts`

**Interfaces:**
- Consumes: `amountToMinor`, `mapAvailability` (Task 3); `PartialExtraction` (Task 1).
- Produces: `extractMeta(root: HTMLElement): PartialExtraction`.

- [ ] **Step 1: Write the failing tests**

`tests/extract-meta.test.ts`:
```ts
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { extractMeta } from '../src/extract/meta';

describe('extractMeta', () => {
  it('extracts og/product meta tags', () => {
    const root = parse(`<html><head>
      <meta property="og:title" content="Wireless Mouse" />
      <meta property="product:price:amount" content="29.90" />
      <meta property="product:price:currency" content="EUR" />
      <meta property="product:availability" content="in stock" />
    </head></html>`);
    expect(extractMeta(root)).toEqual({ title: 'Wireless Mouse', price: 2990, currency: 'EUR', inStock: true });
  });

  it('supports og:price:* variants and name= attribute', () => {
    const root = parse(`<html><head>
      <meta name="og:price:amount" content="12800" />
      <meta name="og:price:currency" content="JPY" />
      <meta name="og:availability" content="oos" />
    </head></html>`);
    expect(extractMeta(root)).toEqual({ price: 12800, currency: 'JPY', inStock: false });
  });

  it('returns {} for pages without product meta', () => {
    const root = parse('<html><head><meta charset="utf-8" /></head></html>');
    expect(extractMeta(root)).toEqual({});
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `../src/extract/meta`.

- [ ] **Step 3: Implement `src/extract/meta.ts`**

Iterate all `<meta>` tags and match on `property`/`name` (avoids relying on attribute-selector support in the HTML parser):
```ts
import type { HTMLElement } from 'node-html-parser';
import { amountToMinor } from '../money';
import type { PartialExtraction } from '../types';
import { mapAvailability } from './availability';

const TITLE_KEYS = ['og:title'];
const PRICE_KEYS = ['product:price:amount', 'og:price:amount'];
const CURRENCY_KEYS = ['product:price:currency', 'og:price:currency'];
const AVAILABILITY_KEYS = ['product:availability', 'og:availability'];

function metaContent(root: HTMLElement, keys: string[]): string | undefined {
  for (const meta of root.querySelectorAll('meta')) {
    const key = meta.getAttribute('property') ?? meta.getAttribute('name');
    if (key && keys.includes(key)) {
      const content = meta.getAttribute('content')?.trim();
      if (content) return content;
    }
  }
  return undefined;
}

export function extractMeta(root: HTMLElement): PartialExtraction {
  const result: PartialExtraction = {};
  const title = metaContent(root, TITLE_KEYS);
  if (title) result.title = title;
  const currency = metaContent(root, CURRENCY_KEYS)?.toUpperCase();
  const amount = metaContent(root, PRICE_KEYS);
  if (amount) {
    const parsed = amountToMinor(amount, currency);
    if (parsed) {
      result.price = parsed.price;
      if (currency) result.currency = currency;
    }
  }
  const inStock = mapAvailability(metaContent(root, AVAILABILITY_KEYS));
  if (inStock !== undefined) result.inStock = inStock;
  return result;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/extract/meta.ts tests/extract-meta.test.ts
git commit -m "feat: add OpenGraph/meta extraction strategy"
```

---

### Task 6: Microdata extraction strategy

**Files:**
- Create: `src/extract/microdata.ts`
- Test: `tests/extract-microdata.test.ts`

**Interfaces:**
- Consumes: `amountToMinor`, `mapAvailability` (Task 3); `PartialExtraction` (Task 1).
- Produces: `extractMicrodata(root: HTMLElement): PartialExtraction`.

- [ ] **Step 1: Write the failing tests**

`tests/extract-microdata.test.ts`:
```ts
import { parse } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { extractMicrodata } from '../src/extract/microdata';

describe('extractMicrodata', () => {
  it('extracts itemprop values, preferring content attributes', () => {
    const root = parse(`<div itemscope itemtype="https://schema.org/Product">
      <h1 itemprop="name">USB-C Hub</h1>
      <span itemprop="price" content="49.99">$49.99</span>
      <meta itemprop="priceCurrency" content="USD" />
      <link itemprop="availability" href="https://schema.org/InStock" />
    </div>`);
    expect(extractMicrodata(root)).toEqual({ title: 'USB-C Hub', price: 4999, currency: 'USD', inStock: true });
  });

  it('parses price from element text when there is no content attribute', () => {
    const root = parse(`<div>
      <span itemprop="price">1,299.00</span>
      <span itemprop="priceCurrency">gbp</span>
    </div>`);
    expect(extractMicrodata(root)).toEqual({ price: 129900, currency: 'GBP' });
  });

  it('returns {} when no itemprops are present', () => {
    const root = parse('<div><p>hello</p></div>');
    expect(extractMicrodata(root)).toEqual({});
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `../src/extract/microdata`.

- [ ] **Step 3: Implement `src/extract/microdata.ts`**

```ts
import type { HTMLElement } from 'node-html-parser';
import { amountToMinor } from '../money';
import type { PartialExtraction } from '../types';
import { mapAvailability } from './availability';

export function extractMicrodata(root: HTMLElement): PartialExtraction {
  const result: PartialExtraction = {};
  let rawPrice: string | undefined;
  let currency: string | undefined;
  for (const el of root.querySelectorAll('*')) {
    const prop = el.getAttribute('itemprop');
    if (!prop) continue;
    const value = (el.getAttribute('content') ?? el.getAttribute('href') ?? el.text).trim();
    if (!value) continue;
    if (prop === 'name' && result.title === undefined) result.title = value;
    if (prop === 'price' && rawPrice === undefined) rawPrice = value;
    if (prop === 'priceCurrency' && currency === undefined) currency = value.toUpperCase();
    if (prop === 'availability' && result.inStock === undefined) {
      const mapped = mapAvailability(value);
      if (mapped !== undefined) result.inStock = mapped;
    }
  }
  if (rawPrice !== undefined) {
    const parsed = amountToMinor(rawPrice, currency);
    if (parsed) {
      result.price = parsed.price;
      if (currency) result.currency = currency;
    }
  }
  return result;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/extract/microdata.ts tests/extract-microdata.test.ts
git commit -m "feat: add microdata extraction strategy"
```

---

### Task 7: Heuristic extraction strategy

**Files:**
- Create: `src/extract/heuristics.ts`
- Test: `tests/extract-heuristics.test.ts`

**Interfaces:**
- Consumes: `parsePrice` (Task 3); `PartialExtraction` (Task 1).
- Produces: `extractHeuristics(root: HTMLElement): PartialExtraction`.

- [ ] **Step 1: Write the failing tests**

`tests/extract-heuristics.test.ts`:
```ts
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `../src/extract/heuristics`.

- [ ] **Step 3: Implement `src/extract/heuristics.ts`**

Out-of-stock patterns are checked FIRST: sold-out pages often still contain "add to cart" markup, so the negative signal is the stronger one.
```ts
import type { HTMLElement } from 'node-html-parser';
import { parsePrice } from '../money';
import type { PartialExtraction } from '../types';

const OUT_OF_STOCK_PATTERNS = [
  /out of stock/i,
  /sold out/i,
  /currently unavailable/i,
  /在庫切れ/,
  /売り切れ/,
  /入荷待ち/,
];

const IN_STOCK_PATTERNS = [
  /in stock/i,
  /add to cart/i,
  /add to basket/i,
  /在庫あり/,
  /カートに入れる/,
];

export function extractHeuristics(root: HTMLElement): PartialExtraction {
  const result: PartialExtraction = {};
  const title = root.querySelector('title')?.text.trim();
  if (title) result.title = title;

  const body = root.text;
  if (OUT_OF_STOCK_PATTERNS.some((re) => re.test(body))) result.inStock = false;
  else if (IN_STOCK_PATTERNS.some((re) => re.test(body))) result.inStock = true;

  for (const el of root.querySelectorAll('*')) {
    const hint = `${el.getAttribute('class') ?? ''} ${el.getAttribute('id') ?? ''}`;
    if (!/price/i.test(hint)) continue;
    const parsed = parsePrice(el.text);
    if (parsed) {
      result.price = parsed.price;
      result.currency = parsed.currency;
      break;
    }
  }
  return result;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/extract/heuristics.ts tests/extract-heuristics.test.ts
git commit -m "feat: add heuristic extraction strategy"
```

---

### Task 8: extract() pipeline + fixture pages

**Files:**
- Create: `src/extract/index.ts`
- Create: `tests/fixtures/jsonld.html`, `tests/fixtures/meta.html`, `tests/fixtures/microdata.html`, `tests/fixtures/heuristics-ja.html`, `tests/fixtures/none.html`
- Test: `tests/extract-pipeline.test.ts`
- Modify: `DEVELOPMENT_LOG.md` (append entry)

**Interfaces:**
- Consumes: the four strategies (Tasks 4–7); `parse` from `node-html-parser`.
- Produces: `extract(html: string, url: string): ExtractionResult` — THE public extraction API. Tasks 12 and 13 call exactly this. The `STRATEGIES` array in this file is the seam where the future AI fallback strategy gets appended (out of v1 scope).

- [ ] **Step 1: Create fixture pages**

`tests/fixtures/jsonld.html` — realistic page where JSON-LD and heuristics disagree on price (pipeline must prefer JSON-LD):
```html
<!DOCTYPE html>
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
</html>
```

`tests/fixtures/meta.html`:
```html
<!DOCTYPE html>
<html>
<head>
  <title>ShopX</title>
  <meta property="og:title" content="Trail Running Shoes" />
  <meta property="product:price:amount" content="89.95" />
  <meta property="product:price:currency" content="EUR" />
  <meta property="product:availability" content="out of stock" />
</head>
<body><h1>Trail Running Shoes</h1></body>
</html>
```

`tests/fixtures/microdata.html`:
```html
<!DOCTYPE html>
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
</html>
```

`tests/fixtures/heuristics-ja.html`:
```html
<!DOCTYPE html>
<html>
<head><title>家電ショップ — ドライヤー</title></head>
<body>
  <h1>ドライヤー</h1>
  <div class="item-price">価格: ¥8,980（税込）</div>
  <p class="stock-status">在庫あり</p>
  <button>カートに入れる</button>
</body>
</html>
```

`tests/fixtures/none.html`:
```html
<!DOCTYPE html>
<html>
<head><title>About Us</title></head>
<body><p>We are a company that makes things.</p></body>
</html>
```

- [ ] **Step 2: Write the failing tests**

`tests/extract-pipeline.test.ts` (fixtures load via Vite `?raw` imports — typed by `vite/client` in `tests/env.d.ts`):
```ts
import { describe, expect, it } from 'vitest';
import { extract } from '../src/extract';
import heuristicsJa from './fixtures/heuristics-ja.html?raw';
import jsonld from './fixtures/jsonld.html?raw';
import meta from './fixtures/meta.html?raw';
import microdata from './fixtures/microdata.html?raw';
import none from './fixtures/none.html?raw';

const URL = 'https://shop.example/item';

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
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `../src/extract`.

- [ ] **Step 4: Implement `src/extract/index.ts`**

```ts
import { parse } from 'node-html-parser';
import type { HTMLElement } from 'node-html-parser';
import type { ExtractionResult, PartialExtraction } from '../types';
import { extractHeuristics } from './heuristics';
import { extractJsonLd } from './jsonld';
import { extractMeta } from './meta';
import { extractMicrodata } from './microdata';

/**
 * Ordered strategy pipeline. Earlier strategies win on conflicts.
 * The future AI fallback (spec: out of v1 scope) is appended here as one more entry.
 */
const STRATEGIES: [string, (root: HTMLElement) => PartialExtraction][] = [
  ['json-ld', extractJsonLd],
  ['meta', extractMeta],
  ['microdata', extractMicrodata],
  ['heuristics', extractHeuristics],
];

export function extract(html: string, _url: string): ExtractionResult {
  const root = parse(html);
  const result: ExtractionResult = { methods: [] };
  for (const [name, strategy] of STRATEGIES) {
    const partial = strategy(root);
    let contributed = false;
    if (partial.title !== undefined && result.title === undefined) {
      result.title = partial.title;
      contributed = true;
    }
    // price and currency travel as a unit — a currency without its price is meaningless
    if (partial.price !== undefined && result.price === undefined) {
      result.price = partial.price;
      result.currency = partial.currency;
      contributed = true;
    }
    if (partial.inStock !== undefined && result.inStock === undefined) {
      result.inStock = partial.inStock;
      contributed = true;
    }
    if (contributed) result.methods.push(name);
  }
  return result;
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test`
Expected: PASS (all suites so far).

- [ ] **Step 6: Update DEVELOPMENT_LOG.md and commit**

Append under Phase 1:
```markdown
### 1.2 Extraction engine (2026-07-08)
- Four pure strategies (json-ld, meta, microdata, heuristics) merged by `extract()` in pipeline order; price+currency merge as a unit; `methods` records contributors per snapshot.
- Heuristics check out-of-stock keywords BEFORE in-stock ones (sold-out pages still contain "add to cart" markup).
- `parsePrice` refuses free text without a currency marker — a model number must never become a price.
- Fixtures are synthetic pages in `tests/fixtures/`, loaded with Vite `?raw` imports (workerd has no fs).
```

```bash
git add src/extract/index.ts tests/fixtures tests/extract-pipeline.test.ts DEVELOPMENT_LOG.md
git commit -m "feat: add extraction pipeline with fixture-driven tests"
```

---

### Task 9: Page fetcher

**Files:**
- Create: `src/fetcher.ts`
- Test: `tests/fetcher.test.ts`

**Interfaces:**
- Consumes: global `fetch` (mocked in tests via `fetchMock` from `cloudflare:test`).
- Produces: `fetchPage(url: string): Promise<FetchPageResult>` where `type FetchPageResult = { ok: true; html: string } | { ok: false; error: string }`. Task 12 and 13 call this.

- [ ] **Step 1: Write the failing tests**

`tests/fetcher.test.ts`:
```ts
import { fetchMock } from 'cloudflare:test';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { fetchPage } from '../src/fetcher';

beforeAll(() => {
  fetchMock.activate();
  fetchMock.disableNetConnect();
});
afterEach(() => fetchMock.assertNoPendingInterceptors());

describe('fetchPage', () => {
  it('returns html on 200 and sends a User-Agent', async () => {
    fetchMock
      .get('https://shop.example')
      .intercept({
        path: '/item',
        headers: { 'user-agent': (ua) => ua.includes('StockChecker') },
      })
      .reply(200, '<html>hi</html>');
    expect(await fetchPage('https://shop.example/item')).toEqual({ ok: true, html: '<html>hi</html>' });
  });

  it('maps non-200 responses to an error result', async () => {
    fetchMock.get('https://shop.example').intercept({ path: '/gone' }).reply(404, 'nope');
    expect(await fetchPage('https://shop.example/gone')).toEqual({ ok: false, error: 'HTTP 404' });
  });

  it('maps network failures to an error result instead of throwing', async () => {
    fetchMock.get('https://down.example').intercept({ path: '/' }).replyWithError(new Error('connect timeout'));
    const result = await fetchPage('https://down.example/');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('timeout');
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `../src/fetcher`.

- [ ] **Step 3: Implement `src/fetcher.ts`**

```ts
export type FetchPageResult = { ok: true; html: string } | { ok: false; error: string };

// Honest UA: looks like a browser but names the bot (spec: "polite guest").
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 StockChecker/1.0';

const TIMEOUT_MS = 10_000;

export async function fetchPage(url: string): Promise<FetchPageResult> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en,ja;q=0.8',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    return { ok: true, html: await res.text() };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS. (If the header-matcher form isn't supported by the installed fetchMock version, drop the `headers` matcher from the first test rather than fighting it — UA sending is also covered implicitly by real-world use.)

- [ ] **Step 5: Commit**

```bash
git add src/fetcher.ts tests/fetcher.test.ts
git commit -m "feat: add page fetcher with timeout and error mapping"
```

---

### Task 10: Alert decision logic

**Files:**
- Create: `src/alerts.ts`
- Test: `tests/alerts.test.ts`

**Interfaces:**
- Consumes: `Snapshot` type (Task 1).
- Produces (Tasks 11 and 12 depend on these exact shapes):
```ts
export type Alert =
  | { type: 'restock' }
  | { type: 'price_drop'; from: number; to: number; currency: string | null }
  | { type: 'price_rise'; from: number; to: number; currency: string | null }
  | { type: 'check_broken'; error: string };

export function decideAlerts(prevOk: Snapshot | null, curr: Snapshot, consecutiveFailures: number): Alert[];
```
- Design note (locked deviation): `prevOk` is the latest previous snapshot **with `status = 'ok'`** (from `getLatestOkSnapshot`, fetched BEFORE inserting `curr`), so a transient fetch error between two good reads cannot swallow a restock/price alert. Price alerts require matching currency. `check_broken` fires when `consecutiveFailures === 3` exactly — once, then silence until recovery.

- [ ] **Step 1: Write the failing tests**

`tests/alerts.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { decideAlerts } from '../src/alerts';
import type { Snapshot } from '../src/types';

let nextId = 1;
function snap(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    id: nextId++,
    product_id: 1,
    checked_at: '2026-07-08T12:00:00Z',
    price: 1999,
    currency: 'USD',
    in_stock: 1,
    status: 'ok',
    extraction_method: 'json-ld',
    error_message: null,
    ...overrides,
  };
}

describe('decideAlerts', () => {
  it('fires restock when stock flips 0 -> 1', () => {
    expect(decideAlerts(snap({ in_stock: 0 }), snap({ in_stock: 1 }), 0)).toEqual([{ type: 'restock' }]);
  });

  it('does NOT alert when stock flips 1 -> 0 (visible on dashboard only)', () => {
    expect(decideAlerts(snap({ in_stock: 1 }), snap({ in_stock: 0 }), 0)).toEqual([]);
  });

  it('does not restock-alert from unknown (null) stock', () => {
    expect(decideAlerts(snap({ in_stock: null }), snap({ in_stock: 1 }), 0)).toEqual([]);
  });

  it('fires price_drop and price_rise', () => {
    expect(decideAlerts(snap({ price: 2000 }), snap({ price: 1500 }), 0)).toEqual([
      { type: 'price_drop', from: 2000, to: 1500, currency: 'USD' },
    ]);
    expect(decideAlerts(snap({ price: 1500 }), snap({ price: 2000 }), 0)).toEqual([
      { type: 'price_rise', from: 1500, to: 2000, currency: 'USD' },
    ]);
  });

  it('skips price alerts when either price is null or currencies differ', () => {
    expect(decideAlerts(snap({ price: null }), snap({ price: 1500 }), 0)).toEqual([]);
    expect(decideAlerts(snap({ price: 2000 }), snap({ price: null, in_stock: 1 }), 0)).toEqual([]);
    expect(decideAlerts(snap({ price: 2000, currency: 'USD' }), snap({ price: 1500, currency: 'EUR' }), 0)).toEqual([]);
  });

  it('can fire restock and price alerts together', () => {
    const alerts = decideAlerts(snap({ in_stock: 0, price: 2000 }), snap({ in_stock: 1, price: 1500 }), 0);
    expect(alerts).toEqual([
      { type: 'restock' },
      { type: 'price_drop', from: 2000, to: 1500, currency: 'USD' },
    ]);
  });

  it('returns nothing on the first-ever ok snapshot', () => {
    expect(decideAlerts(null, snap(), 0)).toEqual([]);
  });

  it('fires check_broken at exactly 3 consecutive failures, silent at 2 and 4', () => {
    const failed = snap({ status: 'fetch_error', price: null, currency: null, in_stock: null, error_message: 'HTTP 500' });
    expect(decideAlerts(snap(), failed, 2)).toEqual([]);
    expect(decideAlerts(snap(), failed, 3)).toEqual([{ type: 'check_broken', error: 'HTTP 500' }]);
    expect(decideAlerts(snap(), failed, 4)).toEqual([]);
  });

  it('treats no_data as a failure and never emits stock/price alerts for it', () => {
    const noData = snap({ status: 'no_data', price: null, currency: null, in_stock: null });
    expect(decideAlerts(snap({ in_stock: 0 }), noData, 3)).toEqual([{ type: 'check_broken', error: 'no_data' }]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `../src/alerts`.

- [ ] **Step 3: Implement `src/alerts.ts`**

```ts
import type { Snapshot } from './types';

export type Alert =
  | { type: 'restock' }
  | { type: 'price_drop'; from: number; to: number; currency: string | null }
  | { type: 'price_rise'; from: number; to: number; currency: string | null }
  | { type: 'check_broken'; error: string };

const BROKEN_THRESHOLD = 3;

/**
 * Pure alert rules.
 * @param prevOk latest previous snapshot with status 'ok' (null if none) — read BEFORE curr was inserted
 * @param curr the snapshot just recorded
 * @param consecutiveFailures consecutive non-ok snapshots counting back from curr inclusive
 */
export function decideAlerts(prevOk: Snapshot | null, curr: Snapshot, consecutiveFailures: number): Alert[] {
  if (curr.status !== 'ok') {
    if (consecutiveFailures === BROKEN_THRESHOLD) {
      return [{ type: 'check_broken', error: curr.error_message ?? curr.status }];
    }
    return [];
  }
  if (!prevOk) return [];

  const alerts: Alert[] = [];
  if (prevOk.in_stock === 0 && curr.in_stock === 1) alerts.push({ type: 'restock' });
  if (
    prevOk.price !== null &&
    curr.price !== null &&
    prevOk.currency === curr.currency &&
    curr.price !== prevOk.price
  ) {
    alerts.push({
      type: curr.price < prevOk.price ? 'price_drop' : 'price_rise',
      from: prevOk.price,
      to: curr.price,
      currency: curr.currency,
    });
  }
  return alerts;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/alerts.ts tests/alerts.test.ts
git commit -m "feat: add pure alert decision logic"
```

---

### Task 11: Discord notifier

**Files:**
- Create: `src/discord.ts`
- Test: `tests/discord.test.ts`

**Interfaces:**
- Consumes: `Alert` (Task 10), `Product` (Task 1), `formatPrice` (Task 3).
- Produces:
  - `formatAlertContent(product: Product, alerts: Alert[]): string`
  - `sendDiscordAlerts(webhookUrl: string, product: Product, alerts: Alert[]): Promise<void>` — no-op on empty alerts; never throws (logs failures). Task 12 calls this.

- [ ] **Step 1: Write the failing tests**

`tests/discord.test.ts`:
```ts
import { fetchMock } from 'cloudflare:test';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { formatAlertContent, sendDiscordAlerts } from '../src/discord';
import type { Product } from '../src/types';

const product: Product = {
  id: 1,
  name: 'PS5',
  url: 'https://shop.example/ps5',
  active: 1,
  created_at: '2026-07-08T00:00:00Z',
};

beforeAll(() => {
  fetchMock.activate();
  fetchMock.disableNetConnect();
});
afterEach(() => fetchMock.assertNoPendingInterceptors());

describe('formatAlertContent', () => {
  it('formats each alert type with the product link', () => {
    const content = formatAlertContent(product, [
      { type: 'restock' },
      { type: 'price_drop', from: 54980, to: 49980, currency: 'JPY' },
      { type: 'check_broken', error: 'HTTP 403' },
    ]);
    expect(content).toContain('🎉 **PS5** is back in stock!');
    expect(content).toContain('📉 **PS5** price drop: ¥54,980 → ¥49,980');
    expect(content).toContain('⚠️ **PS5** can’t be checked anymore (HTTP 403)');
    expect(content).toContain('https://shop.example/ps5');
  });
});

describe('sendDiscordAlerts', () => {
  it('POSTs the content to the webhook', async () => {
    fetchMock
      .get('https://discord.test')
      .intercept({
        method: 'POST',
        path: '/api/webhooks/1/test',
        body: (body) => JSON.parse(String(body)).content.includes('back in stock'),
      })
      .reply(204);
    await sendDiscordAlerts('https://discord.test/api/webhooks/1/test', product, [{ type: 'restock' }]);
  });

  it('does nothing for an empty alert list', async () => {
    await sendDiscordAlerts('https://discord.test/api/webhooks/1/test', product, []);
    // assertNoPendingInterceptors in afterEach also proves no request was attempted
  });

  it('swallows webhook failures instead of throwing', async () => {
    fetchMock.get('https://discord.test').intercept({ method: 'POST', path: '/api/webhooks/1/test' }).reply(500);
    await expect(
      sendDiscordAlerts('https://discord.test/api/webhooks/1/test', product, [{ type: 'restock' }]),
    ).resolves.toBeUndefined();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `../src/discord`.

- [ ] **Step 3: Implement `src/discord.ts`**

```ts
import type { Alert } from './alerts';
import { formatPrice } from './money';
import type { Product } from './types';

export function formatAlertContent(product: Product, alerts: Alert[]): string {
  const lines = alerts.map((alert) => {
    switch (alert.type) {
      case 'restock':
        return `🎉 **${product.name}** is back in stock!`;
      case 'price_drop':
        return `📉 **${product.name}** price drop: ${formatPrice(alert.from, alert.currency)} → ${formatPrice(alert.to, alert.currency)}`;
      case 'price_rise':
        return `📈 **${product.name}** price rise: ${formatPrice(alert.from, alert.currency)} → ${formatPrice(alert.to, alert.currency)}`;
      case 'check_broken':
        return `⚠️ **${product.name}** can’t be checked anymore (${alert.error}). I’ll keep retrying quietly.`;
    }
  });
  lines.push(product.url);
  return lines.join('\n');
}

/** Fire-and-forget: alert delivery must never break a check run. */
export async function sendDiscordAlerts(webhookUrl: string, product: Product, alerts: Alert[]): Promise<void> {
  if (alerts.length === 0) return;
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: formatAlertContent(product, alerts) }),
    });
    if (!res.ok) console.error(`discord webhook failed: HTTP ${res.status}`);
  } catch (err) {
    console.error('discord webhook failed:', err);
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/discord.ts tests/discord.test.ts
git commit -m "feat: add Discord webhook notifier"
```

---

### Task 12: Check orchestration + cron wiring

**Files:**
- Create: `src/checker.ts`
- Modify: `src/index.ts` (add `scheduled` handler)
- Test: `tests/checker.test.ts`
- Modify: `DEVELOPMENT_LOG.md` (append entry)

**Interfaces:**
- Consumes: `fetchPage` (9), `extract` (8), db functions (2), `decideAlerts` (10), `sendDiscordAlerts` (11), `Env` (1).
- Produces:
  - `checkProduct(env: Env, product: Product): Promise<Snapshot>` — Task 13's "check now" endpoint calls this.
  - `runAllChecks(env: Env): Promise<void>` — sequential loop over active products (the sequential await IS the spec's "staggered requests"); one product's crash must not stop the others.

- [ ] **Step 1: Write the failing tests**

`tests/checker.test.ts`:
```ts
import { env, fetchMock } from 'cloudflare:test';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { checkProduct, runAllChecks } from '../src/checker';
import { insertProduct, insertSnapshot, listSnapshots, setProductActive } from '../src/db';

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

  it('sends a Discord restock alert when stock flips', async () => {
    const p = await insertProduct(env.DB, 'PS5', 'https://shop.example/restock');
    await insertSnapshot(env.DB, {
      product_id: p.id, price: 49999, currency: 'USD', in_stock: 0,
      status: 'ok', extraction_method: 'json-ld', error_message: null,
    });
    fetchMock.get('https://shop.example').intercept({ path: '/restock' }).reply(200, IN_STOCK_HTML);
    fetchMock
      .get('https://discord.test')
      .intercept({
        method: 'POST',
        path: '/api/webhooks/1/test',
        body: (body) => JSON.parse(String(body)).content.includes('back in stock'),
      })
      .reply(204);
    await checkProduct(env, p);
    // afterEach assertNoPendingInterceptors proves the webhook was called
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
    await runAllChecks(env);
    expect((await listSnapshots(env.DB, a.id, 10))[0]?.status).toBe('fetch_error');
    expect((await listSnapshots(env.DB, b.id, 10))[0]?.status).toBe('ok');
    expect(await listSnapshots(env.DB, c.id, 10)).toEqual([]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — cannot resolve `../src/checker`.

- [ ] **Step 3: Implement `src/checker.ts`**

```ts
import { decideAlerts } from './alerts';
import { countConsecutiveFailures, getLatestOkSnapshot, insertSnapshot, listActiveProducts } from './db';
import { sendDiscordAlerts } from './discord';
import { extract } from './extract';
import { fetchPage } from './fetcher';
import type { Env, NewSnapshot, Product, Snapshot } from './types';

export async function checkProduct(env: Env, product: Product): Promise<Snapshot> {
  const fetched = await fetchPage(product.url);
  let next: NewSnapshot;
  if (!fetched.ok) {
    next = {
      product_id: product.id,
      price: null,
      currency: null,
      in_stock: null,
      status: 'fetch_error',
      extraction_method: null,
      error_message: fetched.error,
    };
  } else {
    const ex = extract(fetched.html, product.url);
    const hasData = ex.price !== undefined || ex.inStock !== undefined;
    next = {
      product_id: product.id,
      price: ex.price ?? null,
      currency: ex.currency ?? null,
      in_stock: ex.inStock === undefined ? null : ex.inStock ? 1 : 0,
      status: hasData ? 'ok' : 'no_data',
      extraction_method: ex.methods.length > 0 ? ex.methods.join(',') : null,
      error_message: null,
    };
  }

  // Read the comparison baseline BEFORE inserting the new snapshot.
  const prevOk = await getLatestOkSnapshot(env.DB, product.id);
  const inserted = await insertSnapshot(env.DB, next);
  const failures = await countConsecutiveFailures(env.DB, product.id);
  const alerts = decideAlerts(prevOk, inserted, failures);
  if (env.DISCORD_WEBHOOK_URL) {
    await sendDiscordAlerts(env.DISCORD_WEBHOOK_URL, product, alerts);
  }
  return inserted;
}

/** Sequential on purpose: one outbound request at a time is the polite stagger from the spec. */
export async function runAllChecks(env: Env): Promise<void> {
  const products = await listActiveProducts(env.DB);
  for (const product of products) {
    try {
      await checkProduct(env, product);
    } catch (err) {
      console.error(`check failed for product ${product.id} (${product.url}):`, err);
    }
  }
}
```

- [ ] **Step 4: Wire the cron in `src/index.ts`** (replace the whole file)

```ts
import { app } from './app';
import { runAllChecks } from './checker';
import type { Env } from './types';

export default {
  fetch: app.fetch,
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runAllChecks(env));
  },
} satisfies ExportedHandler<Env>;
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npm test` and `npx tsc --noEmit`
Expected: PASS, no type errors.

- [ ] **Step 6: Update DEVELOPMENT_LOG.md and commit**

Append under Phase 1:
```markdown
### 1.3 Checker + cron (2026-07-08)
- `checkProduct`: fetch → extract → snapshot → `decideAlerts(prevOk, inserted, consecutiveFailures)` → Discord. Baseline read BEFORE insert; comparisons use the latest *ok* snapshot so transient errors can't swallow alerts (spec refinement).
- `runAllChecks` loops sequentially (the polite stagger) and try/catches per product.
- Cron wired via `scheduled` handler + `ctx.waitUntil`; schedule lives in wrangler.toml (`*/30 * * * *`).
```

```bash
git add src/checker.ts src/index.ts tests/checker.test.ts DEVELOPMENT_LOG.md
git commit -m "feat: add check orchestration and cron scheduled handler"
```

---

### Task 13: REST API + admin auth

**Files:**
- Create: `src/auth.ts`, `src/api.ts`
- Modify: `src/app.ts` (mount `/api`)
- Create: `.dev.vars` (local secrets — git-ignored; verify with `git status` that it is NOT staged)
- Test: `tests/api.test.ts`
- Modify: `DEVELOPMENT_LOG.md` (append entry)

**Interfaces:**
- Consumes: db functions (2), `checkProduct` (12), `fetchPage` (9), `extract` (8), `Env` (1).
- Produces the HTTP API the dashboard (Tasks 14–16) calls:
  - `POST /api/login` `{password}` → `{ok:true}` or 401 — validates only; the client then sends the password as `Authorization: Bearer <password>` on write calls
  - `GET /api/products` → `ProductWithLatest[]` (public)
  - `POST /api/products` `{name,url}` → 201 `Product` (admin)
  - `DELETE /api/products/:id` → `{ok:true}` or 404 (admin)
  - `PATCH /api/products/:id` `{active:boolean}` → `{ok:true}` or 404 (admin)
  - `GET /api/products/:id/snapshots?limit=200` → `Snapshot[]` newest first (public; limit clamped to 1000)
  - `POST /api/products/:id/check` → `Snapshot` (admin; runs `checkProduct` now)
  - `POST /api/test-check` `{url}` → `{fetched:boolean; error?:string; result?:ExtractionResult}` (admin; no DB writes)

- [ ] **Step 1: Write the failing tests**

`tests/api.test.ts`:
```ts
import { env, fetchMock } from 'cloudflare:test';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app';
import { insertProduct, insertSnapshot } from '../src/db';
import type { Product, Snapshot } from '../src/types';

const AUTH = { Authorization: 'Bearer test-password' };
const JSON_HEADERS = { 'Content-Type': 'application/json' };

function post(path: string, body: unknown, auth = true) {
  return app.request(
    path,
    { method: 'POST', headers: auth ? { ...AUTH, ...JSON_HEADERS } : JSON_HEADERS, body: JSON.stringify(body) },
    env,
  );
}

beforeAll(() => {
  fetchMock.activate();
  fetchMock.disableNetConnect();
});
afterEach(() => fetchMock.assertNoPendingInterceptors());

describe('auth', () => {
  it('login accepts the right password and rejects the wrong one', async () => {
    expect((await post('/api/login', { password: 'test-password' }, false)).status).toBe(200);
    expect((await post('/api/login', { password: 'nope' }, false)).status).toBe(401);
  });

  it('write endpoints require the bearer token', async () => {
    expect((await post('/api/products', { name: 'X', url: 'https://a.example' }, false)).status).toBe(401);
    const res = await app.request('/api/products/1', { method: 'DELETE' }, env);
    expect(res.status).toBe(401);
  });
});

describe('products CRUD', () => {
  it('creates, lists, toggles, and deletes a product', async () => {
    const created = await post('/api/products', { name: 'PS5', url: 'https://shop.example/ps5' });
    expect(created.status).toBe(201);
    const product = await created.json<Product>();
    expect(product.name).toBe('PS5');

    const list = await app.request('/api/products', {}, env);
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
    const res = await app.request(`/api/products/${p.id}/snapshots?limit=5`, {}, env);
    expect(res.status).toBe(200);
    const rows = await res.json<Snapshot[]>();
    expect(rows.map((s) => s.price)).toEqual([200, 100]);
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — 404s / missing modules (only `/api/health` exists).

- [ ] **Step 3: Implement**

`src/auth.ts`:
```ts
import { createMiddleware } from 'hono/factory';
import type { Env } from './types';

export const adminOnly = createMiddleware<{ Bindings: Env }>(async (c, next) => {
  const header = c.req.header('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token || token !== c.env.ADMIN_PASSWORD) {
    return c.json({ error: 'unauthorized' }, 401);
  }
  await next();
});
```

`src/api.ts`:
```ts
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
  const { password } = await jsonBody(c.req.raw);
  if (typeof password !== 'string' || password !== c.env.ADMIN_PASSWORD) {
    return c.json({ error: 'unauthorized' }, 401);
  }
  return c.json({ ok: true });
});

api.get('/products', async (c) => c.json(await listProductsWithLatest(c.env.DB)));

api.post('/products', adminOnly, async (c) => {
  const body = await jsonBody(c.req.raw);
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || !isHttpUrl(body.url)) {
    return c.json({ error: 'name and a valid http(s) url are required' }, 400);
  }
  return c.json(await insertProduct(c.env.DB, name, body.url), 201);
});

api.delete('/products/:id', adminOnly, async (c) => {
  const id = Number(c.req.param('id'));
  if (!(await getProduct(c.env.DB, id))) return c.json({ error: 'not found' }, 404);
  await deleteProduct(c.env.DB, id);
  return c.json({ ok: true });
});

api.patch('/products/:id', adminOnly, async (c) => {
  const id = Number(c.req.param('id'));
  if (!(await getProduct(c.env.DB, id))) return c.json({ error: 'not found' }, 404);
  const body = await jsonBody(c.req.raw);
  if (typeof body.active !== 'boolean') return c.json({ error: 'active must be a boolean' }, 400);
  await setProductActive(c.env.DB, id, body.active);
  return c.json({ ok: true });
});

api.get('/products/:id/snapshots', async (c) => {
  const id = Number(c.req.param('id'));
  const limit = Math.min(Number(c.req.query('limit') ?? 200) || 200, 1000);
  return c.json(await listSnapshots(c.env.DB, id, limit));
});

api.post('/products/:id/check', adminOnly, async (c) => {
  const id = Number(c.req.param('id'));
  const product = await getProduct(c.env.DB, id);
  if (!product) return c.json({ error: 'not found' }, 404);
  return c.json(await checkProduct(c.env, product));
});

api.post('/test-check', adminOnly, async (c) => {
  const body = await jsonBody(c.req.raw);
  if (!isHttpUrl(body.url)) return c.json({ error: 'a valid http(s) url is required' }, 400);
  const fetched = await fetchPage(body.url);
  if (!fetched.ok) return c.json({ fetched: false, error: fetched.error });
  return c.json({ fetched: true, result: extract(fetched.html, body.url) });
});
```

`src/app.ts` (replace the whole file):
```ts
import { Hono } from 'hono';
import { api } from './api';
import type { Env } from './types';

export const app = new Hono<{ Bindings: Env }>();

app.get('/api/health', (c) => c.json({ ok: true }));
app.route('/api', api);
```

`.dev.vars` (local dev only — MUST stay git-ignored; leave the webhook blank to skip alerts locally):
```
ADMIN_PASSWORD=dev-password
DISCORD_WEBHOOK_URL=
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test` and `npx tsc --noEmit`
Expected: PASS, no type errors. Then run `git status` and confirm `.dev.vars` is untracked-ignored (it must NOT appear as a stageable file).

- [ ] **Step 5: Smoke-test against wrangler dev**

```bash
npx wrangler d1 migrations apply stock-checker --local
npm run dev &
sleep 5
curl -s http://localhost:8787/api/health
curl -s -X POST http://localhost:8787/api/products -H 'Authorization: Bearer dev-password' -H 'Content-Type: application/json' -d '{"name":"Test","url":"https://example.com"}'
curl -s http://localhost:8787/api/products
kill %1
```
Expected: `{"ok":true}`, a 201 product JSON, then a list containing it.

- [ ] **Step 6: Update DEVELOPMENT_LOG.md and commit**

Append under Phase 1:
```markdown
### 1.4 REST API + admin auth (2026-07-08)
- Read endpoints public (portfolio demo); writes behind `Authorization: Bearer <ADMIN_PASSWORD>` middleware. `/api/login` just validates the password for the UI.
- `/api/test-check` fetches + extracts with zero DB writes — powers the add-form preview.
- Local secrets in `.dev.vars` (git-ignored).
```

```bash
git add src/auth.ts src/api.ts src/app.ts tests/api.test.ts DEVELOPMENT_LOG.md
git commit -m "feat: add REST API with admin bearer auth"
```

---

### Task 14: Dashboard scaffold + product list

**Files:**
- Create: `web/package.json`, `web/vite.config.ts`, `web/tsconfig.json`, `web/index.html`
- Create: `web/src/main.tsx`, `web/src/App.tsx`, `web/src/api.ts`, `web/src/format.ts`, `web/src/styles.css`
- Create: `web/src/components/ProductList.tsx`, `web/src/components/StockBadge.tsx`, `web/src/components/Sparkline.tsx`
- Modify: `wrangler.toml` (add assets), root `package.json` (scripts)
- Modify: `DEVELOPMENT_LOG.md` (append entry)

**Interfaces:**
- Consumes: the HTTP API (Task 13).
- Produces: the web client module `web/src/api.ts` (Tasks 15–16 import from it):
  - `apiClient.listProducts(): Promise<ProductRow[]>`, `apiClient.snapshots(id: number, limit?: number): Promise<SnapshotRow[]>`, `apiClient.login(password: string): Promise<boolean>`, `apiClient.addProduct(name: string, url: string): Promise<ProductRow>`, `apiClient.deleteProduct(id: number): Promise<void>`, `apiClient.setActive(id: number, active: boolean): Promise<void>`, `apiClient.testCheck(url: string): Promise<TestCheckResult>`, `apiClient.checkNow(id: number): Promise<SnapshotRow>`
  - `isLoggedIn(): boolean`, `setAdminPassword(pw: string | null): void`
  - `formatPrice`, `formatDate` from `web/src/format.ts`; `StockBadge`, `Sparkline` components; hash routes `#/`, `#/add`, `#/product/<id>`.
- No unit tests for the frontend (spec: light manual testing) — each frontend task ends with a scripted manual verification instead.

- [ ] **Step 1: Create the Vite project files**

`web/package.json`:
```json
{
  "name": "stock-checker-web",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1"
  },
  "devDependencies": {
    "@types/react": "^18.3.3",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^4.3.1",
    "typescript": "^5.5.0",
    "vite": "^6.0.0"
  }
}
```

`web/vite.config.ts`:
```ts
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { '/api': 'http://localhost:8787' },
  },
});
```

`web/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true
  },
  "include": ["src"]
}
```

`web/index.html`:
```html
<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Stock Checker</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 2: Write the API client, formatters, and styles**

`web/src/api.ts`:
```ts
export interface ProductRow {
  id: number;
  name: string;
  url: string;
  active: number;
  created_at: string;
  price: number | null;
  currency: string | null;
  in_stock: number | null;
  status: 'ok' | 'no_data' | 'fetch_error' | null;
  checked_at: string | null;
}

export interface SnapshotRow {
  id: number;
  product_id: number;
  checked_at: string;
  price: number | null;
  currency: string | null;
  in_stock: number | null;
  status: 'ok' | 'no_data' | 'fetch_error';
  extraction_method: string | null;
  error_message: string | null;
}

export interface TestCheckResult {
  fetched: boolean;
  error?: string;
  result?: { title?: string; price?: number; currency?: string; inStock?: boolean; methods: string[] };
}

const STORAGE_KEY = 'stock-checker-admin';
let adminPassword: string | null = localStorage.getItem(STORAGE_KEY);

export function isLoggedIn(): boolean {
  return adminPassword !== null;
}

export function setAdminPassword(pw: string | null): void {
  adminPassword = pw;
  if (pw === null) localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, pw);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (adminPassword) headers.set('Authorization', `Bearer ${adminPassword}`);
  if (init.body) headers.set('Content-Type', 'application/json');
  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const apiClient = {
  async login(password: string): Promise<boolean> {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    return res.ok;
  },
  listProducts: () => request<ProductRow[]>('/api/products'),
  addProduct: (name: string, url: string) =>
    request<ProductRow>('/api/products', { method: 'POST', body: JSON.stringify({ name, url }) }),
  deleteProduct: (id: number) => request<{ ok: true }>(`/api/products/${id}`, { method: 'DELETE' }).then(() => undefined),
  setActive: (id: number, active: boolean) =>
    request<{ ok: true }>(`/api/products/${id}`, { method: 'PATCH', body: JSON.stringify({ active }) }).then(() => undefined),
  snapshots: (id: number, limit = 200) => request<SnapshotRow[]>(`/api/products/${id}/snapshots?limit=${limit}`),
  testCheck: (url: string) => request<TestCheckResult>('/api/test-check', { method: 'POST', body: JSON.stringify({ url }) }),
  checkNow: (id: number) => request<SnapshotRow>(`/api/products/${id}/check`, { method: 'POST' }),
};
```

`web/src/format.ts` (mirror of the worker's formatting rules — keep the two in sync if either changes):
```ts
const ZERO_DECIMAL = new Set(['JPY', 'KRW']);

export function formatPrice(minor: number | null, currency: string | null): string {
  if (minor === null) return '—';
  if (!currency) return (minor / 100).toString();
  const digits = ZERO_DECIMAL.has(currency.toUpperCase()) ? 0 : 2;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(minor / 10 ** digits);
}

export function formatDate(iso: string | null): string {
  if (!iso) return 'never';
  return new Date(iso).toLocaleString();
}
```

`web/src/styles.css`:
```css
:root { color-scheme: light dark; font-family: system-ui, sans-serif; }
body { margin: 0; }
.container { max-width: 900px; margin: 0 auto; padding: 1rem; }
header.top { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
header.top h1 { font-size: 1.3rem; }
header.top h1 a { color: inherit; text-decoration: none; }
nav a, button { cursor: pointer; }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 0.5rem; border-bottom: 1px solid #8884; }
.badge { border-radius: 999px; padding: 0.1rem 0.6rem; font-size: 0.85rem; white-space: nowrap; }
.badge.in { background: #16a34a22; color: #16a34a; }
.badge.out { background: #dc262622; color: #dc2626; }
.badge.unknown { background: #6b728022; color: #6b7280; }
.error-text { color: #dc2626; }
.muted { color: #6b7280; font-size: 0.9rem; }
form.stack { display: grid; gap: 0.75rem; max-width: 480px; }
input { padding: 0.45rem; font-size: 1rem; }
pre.preview { background: #8881; padding: 0.75rem; overflow-x: auto; }
.actions { display: flex; gap: 0.5rem; flex-wrap: wrap; }
.sparkline { color: #2563eb; }
```

- [ ] **Step 3: Write the components and app shell**

`web/src/components/StockBadge.tsx`:
```tsx
export function StockBadge({ inStock, status }: { inStock: number | null; status: string | null }) {
  if (status === null) return <span className="badge unknown">never checked</span>;
  if (status !== 'ok') return <span className="badge unknown">⚪ unknown</span>;
  if (inStock === 1) return <span className="badge in">🟢 in stock</span>;
  if (inStock === 0) return <span className="badge out">🔴 out of stock</span>;
  return <span className="badge unknown">⚪ unknown</span>;
}
```

`web/src/components/Sparkline.tsx`:
```tsx
export function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const w = 100;
  const h = 24;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)}`)
    .join(' ');
  return (
    <svg width={w} height={h} className="sparkline" aria-label="price history">
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
```

`web/src/components/ProductList.tsx`:
```tsx
import { useEffect, useState } from 'react';
import { apiClient, type ProductRow } from '../api';
import { formatDate, formatPrice } from '../format';
import { Sparkline } from './Sparkline';
import { StockBadge } from './StockBadge';

export function ProductList() {
  const [products, setProducts] = useState<ProductRow[] | null>(null);
  const [sparks, setSparks] = useState<Record<number, number[]>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .listProducts()
      .then(async (rows) => {
        setProducts(rows);
        const entries = await Promise.all(
          rows.map(async (p) => {
            const snaps = await apiClient.snapshots(p.id, 30);
            const prices = snaps
              .map((s) => s.price)
              .filter((v): v is number => v !== null)
              .reverse();
            return [p.id, prices] as const;
          }),
        );
        setSparks(Object.fromEntries(entries));
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="error-text">Failed to load products: {error}</p>;
  if (products === null) return <p className="muted">Loading…</p>;
  if (products.length === 0) return <p className="muted">No products yet — add one!</p>;

  return (
    <table>
      <thead>
        <tr><th>Product</th><th>Price</th><th>Stock</th><th>Trend</th><th>Last checked</th></tr>
      </thead>
      <tbody>
        {products.map((p) => (
          <tr key={p.id}>
            <td>
              <a href={`#/product/${p.id}`}>{p.name}</a>
              {p.active === 0 && <span className="muted"> (paused)</span>}
            </td>
            <td>{formatPrice(p.price, p.currency)}</td>
            <td><StockBadge inStock={p.in_stock} status={p.status} /></td>
            <td><Sparkline values={sparks[p.id] ?? []} /></td>
            <td className="muted">{formatDate(p.checked_at)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
```

`web/src/App.tsx` (hash routing + login state; the Add and Detail views are placeholder links until Tasks 15–16 replace them):
```tsx
import { useEffect, useState } from 'react';
import { apiClient, isLoggedIn, setAdminPassword } from './api';
import { ProductList } from './components/ProductList';

function useHashRoute(): string {
  const [hash, setHash] = useState(window.location.hash || '#/');
  useEffect(() => {
    const onChange = () => setHash(window.location.hash || '#/');
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return hash;
}

function LoginBar({ loggedIn, onChange }: { loggedIn: boolean; onChange: (v: boolean) => void }) {
  const [pw, setPw] = useState('');
  const [error, setError] = useState(false);
  if (loggedIn) {
    return (
      <span>
        admin ✓{' '}
        <button onClick={() => { setAdminPassword(null); onChange(false); }}>log out</button>
      </span>
    );
  }
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (await apiClient.login(pw)) {
          setAdminPassword(pw);
          setError(false);
          onChange(true);
        } else {
          setError(true);
        }
      }}
    >
      <input type="password" placeholder="admin password" value={pw} onChange={(e) => setPw(e.target.value)} />
      <button type="submit">unlock</button>
      {error && <span className="error-text"> wrong password</span>}
    </form>
  );
}

export default function App() {
  const route = useHashRoute();
  const [loggedIn, setLoggedIn] = useState(isLoggedIn());

  let view = <ProductList />;
  if (route === '#/add') view = <p className="muted">Add form arrives in the next task.</p>;
  else if (route.startsWith('#/product/')) view = <p className="muted">Detail view arrives soon.</p>;

  return (
    <div className="container">
      <header className="top">
        <h1><a href="#/">📦 Stock Checker</a></h1>
        <nav className="actions">
          {loggedIn && <a href="#/add"><button>+ add product</button></a>}
          <LoginBar loggedIn={loggedIn} onChange={setLoggedIn} />
        </nav>
      </header>
      {view}
    </div>
  );
}
```

`web/src/main.tsx`:
```tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
```

- [ ] **Step 4: Wire assets into the Worker**

Append to `wrangler.toml`:
```toml
[assets]
directory = "web/dist"
not_found_handling = "single-page-application"
run_worker_first = ["/api/*"]
```

Update root `package.json` scripts (replace the `scripts` block):
```json
  "scripts": {
    "dev": "npm run build:web && wrangler dev",
    "deploy": "npm run build:web && wrangler deploy",
    "build:web": "npm --prefix web run build",
    "test": "vitest run",
    "test:watch": "vitest"
  },
```

- [ ] **Step 5: Build and verify**

```bash
npm --prefix web install
npm run build:web
npm test
```
Expected: Vite build outputs `web/dist/`; all worker tests still PASS (note: after this task, a fresh clone must run `npm run build:web` once before `npm test`, because wrangler.toml now references `web/dist`). Confirm `git status` shows no `web/dist/` or `web/node_modules/` entries (both are covered by the existing `dist/` and `node_modules/` ignore patterns).

Manual check:
```bash
npm run dev
```
Open http://localhost:8787 — expect the product list (any products added in Task 13's smoke test appear), the login bar unlocks with `dev-password`, and “+ add product” shows after unlock. Ctrl-C when done.

- [ ] **Step 6: Update DEVELOPMENT_LOG.md and commit**

Append:
```markdown
## Phase 2: Dashboard (2026-07-08 → )

### 2.1 React scaffold + product list (2026-07-08)
- Vite/React app in `web/` (own package.json); built `web/dist` served by the Worker via `[assets]` with `run_worker_first = ["/api/*"]` and SPA fallback.
- Hash routing (`#/`, `#/add`, `#/product/<id>`) — no router dependency. Zero-dependency SVG sparkline.
- Gotcha: fresh clones must `npm run build:web` before `npm test` once assets are configured.
```

```bash
git add web wrangler.toml package.json DEVELOPMENT_LOG.md
git commit -m "feat: add React dashboard scaffold with product list"
```

---

### Task 15: Add-product page with test-check preview

**Files:**
- Create: `web/src/components/AddProduct.tsx`
- Modify: `web/src/App.tsx` (route `#/add` to the real component)

**Interfaces:**
- Consumes: `apiClient.testCheck`, `apiClient.addProduct` (Task 14), `formatPrice` (Task 14).
- Produces: the `#/add` screen. Flow (from the spec): fill name + URL → **Test check** shows exactly what the extractor found → **Save** only enabled after a test check ran (any outcome — saving a `no_data` URL is allowed but the user has seen the warning).

- [ ] **Step 1: Implement `web/src/components/AddProduct.tsx`**

```tsx
import { useState } from 'react';
import { apiClient, type TestCheckResult } from '../api';
import { formatPrice } from '../format';

export function AddProduct() {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [checking, setChecking] = useState(false);
  const [preview, setPreview] = useState<TestCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runTestCheck() {
    setChecking(true);
    setError(null);
    setPreview(null);
    try {
      setPreview(await apiClient.testCheck(url));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChecking(false);
    }
  }

  async function save() {
    setError(null);
    try {
      await apiClient.addProduct(name, url);
      window.location.hash = '#/';
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const result = preview?.result;
  return (
    <form className="stack" onSubmit={(e) => e.preventDefault()}>
      <h2>Add a product to watch</h2>
      <input placeholder="Product name" value={name} onChange={(e) => setName(e.target.value)} />
      <input
        placeholder="https://shop.example/product-page"
        value={url}
        onChange={(e) => { setUrl(e.target.value); setPreview(null); }}
      />
      <div className="actions">
        <button onClick={runTestCheck} disabled={!url || checking}>
          {checking ? 'Checking…' : 'Test check'}
        </button>
        <button onClick={save} disabled={!name || preview === null}>Save</button>
      </div>
      {error && <p className="error-text">{error}</p>}
      {preview && !preview.fetched && (
        <p className="error-text">Couldn’t fetch the page: {preview.error}</p>
      )}
      {result && (
        <pre className="preview">{[
          `title:    ${result.title ?? '(none)'}`,
          `price:    ${result.price !== undefined ? formatPrice(result.price, result.currency ?? null) : 'unknown'}`,
          `stock:    ${result.inStock === undefined ? 'unknown' : result.inStock ? 'in stock' : 'out of stock'}`,
          `methods:  ${result.methods.join(', ') || '(none — this site is not readable yet)'}`,
        ].join('\n')}</pre>
      )}
      {result && result.price === undefined && result.inStock === undefined && (
        <p className="error-text">
          No price or stock signals found — checks on this URL will record “no data”.
        </p>
      )}
    </form>
  );
}
```

- [ ] **Step 2: Route it in `web/src/App.tsx`**

Add the import and replace the `#/add` placeholder line:
```tsx
import { AddProduct } from './components/AddProduct';
```
```tsx
  if (route === '#/add') view = <AddProduct />;
```

- [ ] **Step 3: Manual verification**

```bash
npm run dev
```
Open http://localhost:8787, unlock with `dev-password`, go to “+ add product”:
- Enter name `Example` and URL `https://example.com` → Test check → preview shows no signals warning; Save works and returns to the list.
- Enter an invalid URL like `notaurl` → Test check errors cleanly (400 message shown).
Ctrl-C when done.

- [ ] **Step 4: Commit**

```bash
git add web/src/components/AddProduct.tsx web/src/App.tsx
git commit -m "feat: add product form with test-check preview"
```

---

### Task 16: Product detail page (chart, stock timeline, check log)

**Files:**
- Create: `web/src/components/PriceChart.tsx`, `web/src/components/ProductDetail.tsx`
- Modify: `web/src/App.tsx` (route `#/product/<id>`)
- Modify: `DEVELOPMENT_LOG.md` (append entry)

**Interfaces:**
- Consumes: `apiClient.listProducts/snapshots/checkNow/deleteProduct/setActive` (Task 14), `StockBadge`, `formatPrice`, `formatDate` (Task 14).
- Produces: the `#/product/<id>` screen — SVG price history chart, stock timeline strip, last-20 check log, and admin actions (check now / pause-resume / delete).

- [ ] **Step 1: Implement `web/src/components/PriceChart.tsx`**

```tsx
import type { SnapshotRow } from '../api';
import { formatPrice } from '../format';

/** Chronological price line + a stock strip underneath (green/red/gray per check). */
export function PriceChart({ snapshots }: { snapshots: SnapshotRow[] }) {
  const chrono = [...snapshots].reverse(); // API returns newest first
  const priced = chrono.filter((s): s is SnapshotRow & { price: number } => s.price !== null);
  const w = 640;
  const h = 180;
  const stripH = 10;

  let line = null;
  if (priced.length >= 2) {
    const min = Math.min(...priced.map((s) => s.price));
    const max = Math.max(...priced.map((s) => s.price));
    const span = max - min || 1;
    const points = priced
      .map((s, i) => `${((i / (priced.length - 1)) * (w - 60) + 50).toFixed(1)},${(h - 20 - ((s.price - min) / span) * (h - 40)).toFixed(1)}`)
      .join(' ');
    const currency = priced[priced.length - 1].currency;
    line = (
      <>
        <polyline points={points} fill="none" stroke="#2563eb" strokeWidth="2" />
        <text x="4" y="16" fontSize="11">{formatPrice(max, currency)}</text>
        <text x="4" y={h - 22} fontSize="11">{formatPrice(min, currency)}</text>
      </>
    );
  }

  return (
    <svg width={w} height={h + stripH + 4} role="img" aria-label="price and stock history" style={{ maxWidth: '100%' }}>
      {line ?? <text x={w / 2} y={h / 2} textAnchor="middle" fontSize="12">not enough price data yet</text>}
      {chrono.map((s, i) => {
        const color = s.status !== 'ok' ? '#6b7280' : s.in_stock === 1 ? '#16a34a' : s.in_stock === 0 ? '#dc2626' : '#6b7280';
        const segW = (w - 60) / chrono.length;
        return <rect key={s.id} x={50 + i * segW} y={h + 2} width={Math.max(segW - 1, 1)} height={stripH} fill={color} />;
      })}
    </svg>
  );
}
```

- [ ] **Step 2: Implement `web/src/components/ProductDetail.tsx`**

```tsx
import { useCallback, useEffect, useState } from 'react';
import { apiClient, type ProductRow, type SnapshotRow } from '../api';
import { formatDate, formatPrice } from '../format';
import { PriceChart } from './PriceChart';
import { StockBadge } from './StockBadge';

export function ProductDetail({ id, loggedIn }: { id: number; loggedIn: boolean }) {
  const [product, setProduct] = useState<ProductRow | null>(null);
  const [snapshots, setSnapshots] = useState<SnapshotRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [products, snaps] = await Promise.all([apiClient.listProducts(), apiClient.snapshots(id, 500)]);
      setProduct(products.find((p) => p.id === id) ?? null);
      setSnapshots(snaps);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  if (error) return <p className="error-text">{error}</p>;
  if (product === null) return <p className="muted">Loading… (or product not found)</p>;

  async function action(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const latest = snapshots[0];
  return (
    <div>
      <h2>{product.name}</h2>
      <p>
        <StockBadge inStock={product.in_stock} status={product.status} />{' '}
        <strong>{formatPrice(product.price, product.currency)}</strong>{' '}
        <span className="muted">last checked {formatDate(product.checked_at)}</span>
      </p>
      <p><a href={product.url} target="_blank" rel="noreferrer">{product.url}</a></p>
      {latest && latest.status !== 'ok' && (
        <p className="error-text">
          ⚠️ Last check couldn’t read this page ({latest.error_message ?? latest.status}) — data may be stale.
        </p>
      )}
      {loggedIn && (
        <p className="actions">
          <button disabled={busy} onClick={() => action(() => apiClient.checkNow(product.id))}>Check now</button>
          <button disabled={busy} onClick={() => action(() => apiClient.setActive(product.id, product.active === 0))}>
            {product.active === 1 ? 'Pause' : 'Resume'}
          </button>
          <button
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Delete ${product.name} and its history?`)) {
                void action(async () => {
                  await apiClient.deleteProduct(product.id);
                  window.location.hash = '#/';
                });
              }
            }}
          >
            Delete
          </button>
        </p>
      )}
      <PriceChart snapshots={snapshots} />
      <h3>Recent checks</h3>
      <table>
        <thead>
          <tr><th>When</th><th>Status</th><th>Price</th><th>Stock</th><th>Method</th></tr>
        </thead>
        <tbody>
          {snapshots.slice(0, 20).map((s) => (
            <tr key={s.id}>
              <td className="muted">{formatDate(s.checked_at)}</td>
              <td>{s.status === 'ok' ? 'ok' : <span className="error-text">{s.status}{s.error_message ? `: ${s.error_message}` : ''}</span>}</td>
              <td>{formatPrice(s.price, s.currency)}</td>
              <td>{s.in_stock === 1 ? 'in' : s.in_stock === 0 ? 'out' : '—'}</td>
              <td className="muted">{s.extraction_method ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 3: Route it in `web/src/App.tsx`**

Add the import and replace the `#/product/` placeholder:
```tsx
import { ProductDetail } from './components/ProductDetail';
```
```tsx
  else if (route.startsWith('#/product/')) {
    const id = Number(route.slice('#/product/'.length));
    view = Number.isFinite(id) ? <ProductDetail id={id} loggedIn={loggedIn} /> : <ProductList />;
  }
```

- [ ] **Step 4: Manual verification**

```bash
npm run dev
```
Open http://localhost:8787, click a product:
- Detail shows badge, price, link, chart area (or “not enough price data yet”), and the check log.
- Unlock as admin → “Check now” appends a row to the log; Pause/Resume flips the label; Delete (confirm dialog) returns to the list.
Ctrl-C when done.

- [ ] **Step 5: Update DEVELOPMENT_LOG.md and commit**

Append under Phase 2:
```markdown
### 2.2 Add-product + detail views (2026-07-08)
- Add form gates Save behind a test-check preview (uses `/api/test-check`, zero DB writes).
- Detail: zero-dependency SVG price chart + stock strip (green/red/gray per check), last-20 check log with extraction methods, admin actions (check now / pause / delete).
```

```bash
git add web/src DEVELOPMENT_LOG.md
git commit -m "feat: add product detail view with price chart and check log"
```

---

### Task 17: Deploy to Cloudflare + docs refresh

**Files:**
- Modify: `wrangler.toml` (real `database_id`)
- Modify: `README.md`, `README.ja.md` (status, live URL, verified commands — LOCKSTEP: every factual edit lands in both)
- Modify: `ARCHITECTURE.md` (fill section 5 with real snippets, drop the status note)
- Modify: `DEVELOPMENT_LOG.md` (deployment entry)

**Interfaces:**
- Consumes: everything. Produces: the live deployment + honest docs.
- Needs from the user (ask before starting this task): a Cloudflare account login via `npx wrangler login`, a Discord webhook URL, and a chosen admin password.

- [ ] **Step 1: Create the production database and apply migrations**

```bash
npx wrangler login
npx wrangler d1 create stock-checker
```
Copy the `database_id` from the output into `wrangler.toml`, replacing `local-placeholder`. Then:
```bash
npx wrangler d1 migrations apply stock-checker --remote
```
Expected: `0001_init.sql` applied remotely.

- [ ] **Step 2: Set production secrets**

```bash
npx wrangler secret put ADMIN_PASSWORD        # paste the chosen admin password
npx wrangler secret put DISCORD_WEBHOOK_URL   # paste the Discord webhook URL
```

- [ ] **Step 3: Deploy and verify**

```bash
npm test
npm run deploy
```
Expected: tests green, deploy prints the workers.dev URL. Then verify:
```bash
curl -s https://stock-checker.<your-subdomain>.workers.dev/api/health
```
Expected: `{"ok":true}`. In the browser: open the URL, unlock with the admin password, add a real product URL, run Test check, save, press “Check now”, and confirm a snapshot appears. In the Cloudflare dashboard (Workers → stock-checker → Settings → Triggers) confirm the `*/30 * * * *` cron is listed. If the webhook is set, temporarily add a product whose page you control (or use `wrangler tail` on the next cron tick) to confirm alert delivery end-to-end.

- [ ] **Step 4: Refresh the docs (lockstep READMEs + ARCHITECTURE)**

- `README.md` + `README.ja.md`: remove the “in development” status blockquote, add the `🔗 **Live:**` line with the real URL under the tagline, and correct any command that differs from what you actually ran (both files, same facts).
- `ARCHITECTURE.md`: delete the status note blockquote; fill section 5 “Key parts in code” with 3 short REAL snippets copied from the final source — the `STRATEGIES` array from `src/extract/index.ts`, the core of `decideAlerts` from `src/alerts.ts`, and the fetch→extract→snapshot→alert body of `checkProduct` from `src/checker.ts` — each followed by 1–3 sentences of *why*.
- `DEVELOPMENT_LOG.md`: append:
```markdown
## Phase 3: Deployment (2026-07-08)

### 3.1 Cloudflare deploy (2026-07-08)
- D1 created (`wrangler d1 create stock-checker`), migrations applied `--remote`, secrets set via `wrangler secret put`.
- Live at: <the workers.dev URL>. Cron `*/30 * * * *` confirmed in the dashboard.
- End-to-end verified: add product → test check → save → check now → snapshot visible; Discord alert delivery confirmed.
```
(Replace the URL placeholder with the real one — never commit a `<...>` placeholder.)

- [ ] **Step 5: Final check and commit**

```bash
npm test
grep -rn "TBD\|TODO\|local-placeholder" README.md README.ja.md ARCHITECTURE.md DEVELOPMENT_LOG.md wrangler.toml
```
Expected: tests PASS; grep finds nothing.
```bash
git add wrangler.toml README.md README.ja.md ARCHITECTURE.md DEVELOPMENT_LOG.md
git commit -m "chore: deploy to Cloudflare and refresh docs with live URL"
git push
```

---

## Plan self-review notes (2026-07-08)

Checked against the spec section by section:
- **Goals 1–5** → Tasks 8/13/15 (any-URL add + preview), 12 (30-min checks + history), 10/11 (all four alert rules incl. out-of-stock silence and the exactly-3 broken rule), 17 ($0 deploy), 8 (`STRATEGIES` array is the documented AI-fallback seam; v1 ships without it).
- **Non-goals hold**: no accounts, no per-site adapters, no headless browser, no retry queues, no purchasing.
- **Deviations are deliberate and documented in-plan**: latest-*ok*-snapshot comparison baseline (Task 10), same-currency guard on price alerts (Task 10), SVG chart instead of a chart lib (Task 16), PreOrder→false (Task 3).
- **Type consistency**: all domain types live only in `src/types.ts` (Task 1); `web/src/api.ts` mirrors them as `ProductRow`/`SnapshotRow` (documented in Task 14).
- **Docs policy**: DEVELOPMENT_LOG steps in Tasks 2, 8, 12, 13, 14, 16; full README(×2)/ARCHITECTURE refresh in Task 17.




