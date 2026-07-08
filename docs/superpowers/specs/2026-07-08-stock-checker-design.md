# Stock Checker — Design Spec

**Date:** 2026-07-08
**Status:** Approved design, pre-implementation

## What it is

A self-hosted product watcher. You give it a product name and any product-page URL; it
checks the page on a schedule, tracks **stock availability and price over time**, shows
both on a web dashboard, and pings a **Discord** channel when something changes
(restock, price drop, price rise, or the page becoming unreadable).

Built as a portfolio hobby project. Hard constraints: **$0 hosting** (excluding optional
AI costs later), **TypeScript** end to end, and a clean upgrade path to **AI-powered
extraction**.

## Goals

1. Add a product by name + URL from a web dashboard; works on arbitrary sites (generic
   extraction, no per-site adapters).
2. Automatic checks every 30 minutes via scheduled jobs; full price/stock history kept.
3. Discord alerts on: restock, price drop, price rise, repeated check failures.
4. Deployed live at $0/month, shareable as a portfolio piece.
5. Extraction designed so an AI fallback (Claude Haiku) can be added later behind a flag.

## Non-goals (YAGNI)

- No user accounts / multi-tenancy — single admin password for write operations.
- No per-site scraper adapters.
- No headless-browser rendering (JS-only pages are out of scope for v1; that gap is the
  AI upgrade's job later).
- No retry queues or dead-letter handling — the next cron tick is the retry.
- No purchase automation. This watches; it never buys.

## Architecture

One Cloudflare Worker (free tier), one D1 database, one Discord webhook.

```
                    ┌─────────────────────────────┐
  Browser ──────────►  Hono app (single Worker)   │
  (dashboard)       │  ├─ Static assets (React UI)│
                    │  ├─ REST API (/api/*)       │
  Cron (30 min) ────►  └─ Scheduled handler       │──► Discord webhook
                    └────────────┬────────────────┘
                                 ▼
                          D1 (SQLite)
```

- **Hono app** serves the built React dashboard as static assets and exposes the REST
  API (list/add/delete products, history, manual "check now", test-extract).
- **Scheduled handler** runs on a Cron Trigger every 30 minutes: fetch each active
  product's page → extract → save snapshot → diff against previous snapshot → alert.
- **Auth:** dashboard is publicly viewable (portfolio demo); mutating endpoints require
  an admin password stored as a Worker secret, sent as a bearer token after a simple
  login and kept in `localStorage`.

### Stack

| Layer | Choice | Why |
|---|---|---|
| Runtime/host | Cloudflare Workers (free tier) | Real cron on the free plan (unlike Vercel Hobby's once-a-day), one platform for API + cron + static assets |
| Web framework | Hono | Tiny, Workers-native, TypeScript-first |
| Database | Cloudflare D1 (SQLite) | Free tier, zero ops, SQL history queries |
| Frontend | React + Vite, served as Worker static assets | Recognizable portfolio stack, no separate deploy |
| Alerts | Discord webhook | Free, no API key, one HTTP POST |
| Tests | Vitest + Cloudflare Workers test pool | Local D1, no deploy needed to test |

## Data model

Two tables.

**`products`**
| Column | Type | Notes |
|---|---|---|
| `id` | integer PK | |
| `name` | text | user-supplied display name |
| `url` | text | product page URL |
| `active` | boolean | inactive products are skipped by cron |
| `created_at` | text (ISO 8601) | |

**`snapshots`** — one row per check, append-only; this *is* the history.
| Column | Type | Notes |
|---|---|---|
| `id` | integer PK | |
| `product_id` | integer FK → products | |
| `checked_at` | text (ISO 8601) | |
| `price` | integer, nullable | minor units (cents/yen); null = unknown |
| `currency` | text, nullable | ISO 4217 (e.g. `JPY`, `USD`) |
| `in_stock` | boolean, nullable | null = unknown, never guessed |
| `status` | text | `ok` \| `no_data` \| `fetch_error` |
| `extraction_method` | text, nullable | comma-joined strategies that hit (e.g. `json-ld,meta`) |
| `error_message` | text, nullable | populated for `fetch_error` |

A product's "current state" is its latest snapshot. Alert decisions compare the two
latest snapshots — no separate alerts table.

## Extraction engine (core module)

A **pure function** — no network, no DB — which makes it the unit-testable heart of the
project:

```ts
extract(html: string, url: string): ExtractionResult
// → { title?, price?, currency?, inStock?, methods: string[] }
```

Internally, an ordered pipeline of strategies; each contributes partial data and earlier
strategies win on conflicts:

1. **JSON-LD** — `schema.org/Product` + `Offer` (price, priceCurrency, availability).
   Highest accuracy; most e-commerce sites ship it.
2. **OpenGraph / meta tags** — `og:price:amount`, `product:availability`, etc.
3. **Microdata** — `itemprop="price"` and friends.
4. **Heuristic scan** — currency-pattern regexes near price-like elements; stock
   keywords in English and Japanese (`in stock`, `out of stock`, `在庫あり`,
   `売り切れ`, …).

`methods` records which strategies produced data, stored on each snapshot — per-product
extraction reliability becomes visible, and later shows exactly where an AI fallback
would earn its cost.

**Fetcher** (separate module): browser-like User-Agent, 10-second timeout, follows
redirects; non-200 or network failure → `fetch_error` snapshot. One request per product
per cycle, staggered — polite scraping only.

### AI upgrade path (later, out of v1 scope)

The pipeline is a list, so the upgrade is appending one strategy: `aiExtract`, which
sends stripped page text to Claude Haiku **only when** heuristics return nothing.
Gated behind a config flag + API-key secret; costs nothing until enabled.

## Scheduler & alerts

Every cron tick (30 min, set in `wrangler.toml`), for each active product:
fetch → extract → append snapshot → compare with previous snapshot → maybe alert.

Alert rules:
- **Restock** — `in_stock` flips false → true.
- **Out of stock** is *not* alerted (visible on dashboard; avoids noise).
- **Price drop** and **price rise** — any change in `price`.
- **Check broken** — after **3 consecutive** non-`ok` snapshots, send one warning, then
  stay silent until a check succeeds again (counter resets).

Discord message: product name, what changed (old → new), link to the product page.
Webhook URL is a Worker secret. Discord/D1 outages during a tick are logged and skipped
— the next tick retries naturally.

## Dashboard (React + Vite)

Three screens:
1. **Product list** — name, current price, stock badge (in stock / out / unknown),
   last-checked time, small price sparkline per product.
2. **Product detail** — price history chart (lightweight chart lib), stock timeline,
   recent check log including errors.
3. **Add product** — name + URL form with a **"Test check"** button that runs
   fetch+extract immediately and previews the result *before* saving — instant feedback
   on whether a site is extractable, and a great live demo.

Write actions (add/delete/toggle) require the admin password; viewing is public.

## Error handling

- Extraction finds nothing → snapshot `status = no_data`; UI shows a "can't read this
  site" warning rather than stale data.
- Fetch failure → `status = fetch_error` with message; feeds the consecutive-failure
  alert rule.
- Partial data is stored as-is; `null` always means unknown, never guessed.
- No retry machinery — the 30-minute cadence is the retry loop.

## Testing

- **Extractor**: fixture HTML files (saved real product pages + synthetic edge cases) →
  the bulk of the suite; built test-first (TDD).
- **Alert logic** (snapshot diff → alert decisions): pure functions, unit tests.
- **API + cron handler**: integration tests via Vitest with the Workers test pool and
  local D1.
- **Frontend**: light manual testing; not the interesting part of this project.

## Documentation (maintained throughout development)

The repo carries `README.md` + `README.ja.md` (bilingual, lockstep), `ARCHITECTURE.md`,
and `DEVELOPMENT_LOG.md` from day one, updated as development proceeds — every
significant change lands with its doc updates.

## Success criteria

- Add a real product URL from the dashboard, see a correct test-extract preview.
- Cron produces snapshots on schedule; history chart grows.
- Flipping a fixture product's stock/price produces the right Discord alert.
- Deployed on Cloudflare free tier with a shareable URL; monthly cost $0.
