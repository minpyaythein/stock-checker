# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A self-hosted product watcher on Cloudflare Workers. A 15-minute cron — gated by a
user-set schedule (interval / JST hours / weekdays, stored in D1 `settings`) — fetches
each active product's page, runs a generic HTML extractor (no per-site scrapers), appends
an immutable snapshot to D1, and pings Discord when an item is in stock or at/below the
user's target price. Hono serves the API + a React/Vite dashboard from the same Worker.

`ARCHITECTURE.md` is the "explain the design out loud" doc; `DEVELOPMENT_LOG.md` is the dated
build record; `docs/superpowers/specs/` holds the approved design. Read `ARCHITECTURE.md`
before changing extraction, alerting, or the snapshot model — the reasoning lives there.

## Commands

```bash
./local_setup.sh   # one-shot local bootstrap: deps + .dev.vars + local D1 + dev server (idempotent)

npm run dev        # build web then `wrangler dev` at http://localhost:8787
npm test           # vitest run (Workers pool + local D1)
npm run test:watch
npm run deploy     # build web then wrangler deploy
npm run build:web  # build the React dashboard into web/dist (Worker serves this)

npx vitest run tests/money.test.ts          # single test file
npx vitest run -t "in stock"                # tests matching a name
```

`npm run dev`/`deploy` build the web bundle first — the Worker serves `web/dist` as static
assets, so a stale/missing bundle means the dashboard won't reflect frontend changes. The
`web/` directory is its own npm package with its own `package-lock.json`.

Cron does **not** auto-fire under `wrangler dev`. Trigger a check via a product's "check now"
button, or: `curl "http://localhost:8787/__scheduled?cron=manual"` — any cron spec other
than the production `*/15 * * * *` bypasses the schedule gate on purpose (src/index.ts),
so manual triggers always run.

After changing `migrations/`, apply locally: `wrangler d1 migrations apply stock-checker --local`.

## Non-obvious architecture

**Snapshots are the single source of truth.** There is no mutable "current state" anywhere.
Current state = the latest snapshot; history = the whole table; alerting = comparing the two
newest snapshots. Nothing is ever updated in place. When adding a feature, resist introducing
a mutable status column — derive it from snapshots instead.

**`null` means unknown, never a guess.** Price/currency/in_stock are nullable throughout
(`src/types.ts`). Extraction returns fields as `undefined` when not found; the DB stores them
as `null`. Never substitute a default (0, false, "USD") for a missing value.

**The extractor is a pure function** (`src/extract/index.ts`): `extract(html, url)`. It runs an
ordered strategy pipeline — `json-ld → meta → microdata → heuristics` — where **earlier
strategies win conflicts** and `methods[]` records which ones contributed. Price and currency
travel as a unit (a currency without its price is discarded). This is the testable heart and
the intended seam for a future flag-gated AI fallback (append one more strategy). Tests feed
fixture HTML from `tests/fixtures/`.

**Alerting is pure too** (`src/alerts.ts`): `decideAlerts(ctx)` takes the previous ok
snapshot, the new one, a manual-check flag, the product's target price/currency, and the
per-kind last-notified timestamps. Rules: in-stock pings on the out→in transition + at
most one reminder per 24h while in stock (manual checks always ping when in stock);
price pings only at/below the user-set target in the same currency (crossing + 24h
reminder; rises are silent); broken-check warns once at exactly 3 consecutive failures.
After a send, `checker.ts` stamps `stock_notified_at`/`price_notified_at` on the product.
The comparison baseline (`getLatestOkSnapshot`) must be read **before** inserting the new
snapshot — order matters.

**The schedule gates cron ticks, it doesn't change the cron.** wrangler.toml fires every
15 min; `src/schedule.ts` `shouldRunNow(schedule, now)` decides per tick (interval aligned
to JST midnight, JST time window with past-midnight wrap, JST weekdays). The schedule is a
JSON row in the D1 `settings` table (`GET/PUT /api/schedule`, edited at `#/settings`).

**Checks run sequentially on purpose** (`runAllChecks` in `src/checker.ts`): one outbound request
at a time is the polite-scraping stagger. Don't parallelize it.

**Reads are public, writes are admin-only (guest mode).** `src/api.ts` applies the
`adminOnly` middleware (`src/auth.ts`, HTTP Basic `ADMIN_USERNAME`/`ADMIN_PASSWORD`) to
every **non-GET** `/api/*` route except `/api/login`; GET routes are public so the
dashboard doubles as a shareable read-only demo. Keep "check now" and "test check" as
POSTs — they make the server fetch URLs and spend the free-tier check budget, so they
must stay behind auth. Single admin account, no user table by design. The frontend
mirrors this: no stored credentials = guest (read-only banner + hidden write controls),
`#/login` is a route, `#/add` is the only admin-only page.

**Money is integer minor units** (cents/yen) with a separate currency column — never floats.
See `src/money.ts`.

## Layout

- `src/index.ts` — Worker entry: `fetch` (Hono app) + `scheduled` (cron → `runAllChecks`).
- `src/app.ts` / `src/api.ts` — routes. `/api/health` is public; everything else is gated.
- `src/checker.ts` — orchestrates fetch → extract → store → alert per product.
- `src/extract/*` — the strategy pipeline (one file per strategy).
- `src/db.ts` — all D1 queries. `src/fetcher.ts` — the fetch (browser UA, 10s timeout).
- `web/` — separate React/Vite package; built into `web/dist`, served by the Worker.

## Config & secrets

`wrangler.toml` holds the cron schedule, D1 binding, and static-asset config. Secrets
(`ADMIN_USERNAME`, `ADMIN_PASSWORD`, and the per-channel `DISCORD_WEBHOOK_STOCK` /
`DISCORD_WEBHOOK_PRICE` / `DISCORD_WEBHOOK_ERROR` — each optional, unset disables that
alert kind) are Worker secrets in prod (`wrangler secret put`) and live in git-ignored
`.dev.vars` locally (wrangler's local-secrets file; it takes precedence over `.env`, so
keep local secrets only there). Test values are hardcoded in
`vitest.config.ts`. Alert routing lives in `src/discord.ts` `webhookFor`/`dispatchAlerts`.

Production is live at https://stock-checker.minpyaythein.dev (custom domain on the
`minpyaythein.dev` Cloudflare zone; the workers.dev URL is disabled — attaching a
route disables it by default). First deployed 2026-07-16; see DEVELOPMENT_LOG
Phase 4 for the deploy steps.
