# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A self-hosted product watcher on Cloudflare Workers. A 30-minute cron fetches each active
product's page, runs a generic HTML extractor (no per-site scrapers), appends an immutable
snapshot to D1, and posts Discord alerts on stock/price transitions. Hono serves the API +
a React/Vite dashboard from the same Worker.

`ARCHITECTURE.md` is the "explain the design out loud" doc; `DEVELOPMENT_LOG.md` is the dated
build record; `docs/superpowers/specs/` holds the approved design. Read `ARCHITECTURE.md`
before changing extraction, alerting, or the snapshot model — the reasoning lives there.

## Commands

```bash
./local_setup.sh   # one-shot local bootstrap: deps + .env + local D1 + dev server (idempotent)

npm run dev        # build web then `wrangler dev` at http://localhost:8787
npm test           # vitest run (Workers pool + local D1)
npm run test:watch
npm run deploy     # build web then wrangler deploy
npm run build:web  # build the React dashboard into web/dist (Worker serves this)

npx vitest run tests/money.test.ts          # single test file
npx vitest run -t "restock"                 # tests matching a name
```

`npm run dev`/`deploy` build the web bundle first — the Worker serves `web/dist` as static
assets, so a stale/missing bundle means the dashboard won't reflect frontend changes. The
`web/` directory is its own npm package with its own `package-lock.json`.

Cron does **not** auto-fire under `wrangler dev`. Trigger a check via a product's "check now"
button, or: `curl "http://localhost:8787/__scheduled?cron=*/30+*+*+*+*"`.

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

**Alerting is pure too** (`src/alerts.ts`): `decideAlerts(previous, current, consecutiveFailures)`.
Alerts fire only on transitions (restock false→true, price drop/rise) plus a one-time warning
after 3 consecutive failures. In `src/checker.ts`, the comparison baseline (`getLatestOkSnapshot`)
must be read **before** inserting the new snapshot — order matters.

**Checks run sequentially on purpose** (`runAllChecks` in `src/checker.ts`): one outbound request
at a time is the polite-scraping stagger. Don't parallelize it.

**The whole app is private.** `src/auth.ts` `adminOnly` middleware validates HTTP Basic
credentials (`ADMIN_USERNAME`/`ADMIN_PASSWORD`) on every `/api/*` route except `/api/login`
and `/api/health`. Reads are gated too — there is no anonymous access. Single admin account,
no user table by design.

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
(`ADMIN_USERNAME`, `ADMIN_PASSWORD`, `DISCORD_WEBHOOK_URL`) are Worker secrets in prod
(`wrangler secret put`) and live in git-ignored `.env` locally (wrangler 4.x loads it natively).
Test values are hardcoded in `vitest.config.ts`.
