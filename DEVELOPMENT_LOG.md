# Stock Checker Development Log

A specific, dated record of what was built and decided. Read this when picking up after a break.

---

## Project at a glance

- **Workspace**: stock-checker
- **What it is**: generic product stock & price watcher — any URL, scheduled checks, dashboard + Discord alerts
- **Stack**: TypeScript, Hono on Cloudflare Workers, D1 (SQLite), React + Vite, Vitest
- **Hosting**: Cloudflare Workers free tier (planned; not yet deployed)
- **Repo**: https://github.com/minpyaythein/stock-checker (public)
- **Docs policy**: README (EN/JA), ARCHITECTURE, and this log are updated alongside development, not after

---

## Phase 0: Design (2026-07-08)

### 0.1 Brainstorming & decisions (2026-07-08)
- Scoped via superpowers brainstorming session. Decisions, in order:
  - Track **availability + price** (not just stock).
  - **Web dashboard** as the main interface (portfolio visibility).
  - **Auto checks + Discord alerts** (restock, price drop/rise, broken-check warning).
  - **Generic any-URL extraction** — no per-site adapters; layered strategies
    (JSON-LD → meta → microdata → heuristics), AI fallback planned as a later strategy.
  - **Deployed at $0** — chose Cloudflare Workers + Cron Triggers + D1 over
    (a) Vercel/Supabase (Hobby cron is once-a-day — dealbreaker) and
    (b) GitHub Actions engine (free Playwright, but unreliable cron timing and clunky
    add-product flow).
  - **TypeScript** end to end; Hono + React/Vite.
- Spec written and approved: `docs/superpowers/specs/2026-07-08-stock-checker-design.md`.

### 0.2 Project scaffold & docs (2026-07-08)
- Git repo initialized (`main`); companion docs created at the root: `README.md`,
  `README.ja.md` (lockstep twins), `ARCHITECTURE.md`, `DEVELOPMENT_LOG.md`.
- Standing instruction from the user: keep these docs updated as development proceeds.

---

## Phase 1: Core engine (2026-07-08 → )

### 1.1 Worker scaffold + D1 schema (2026-07-09)
- Scaffolded Hono worker with @cloudflare/vitest-pool-workers test harness (migrations auto-applied per test run).
- `migrations/0001_init.sql`: `products` + append-only `snapshots`; ISO-8601 UTC defaults via `strftime`.
- `src/db.ts` is the only file that touches D1; alert-relevant queries: `getLatestOkSnapshot`, `countConsecutiveFailures` (capped at 4 — the rules only need "exactly 3").

### 1.2 Extraction engine (2026-07-09)
- Four pure strategies (json-ld, meta, microdata, heuristics) merged by `extract()` in pipeline order; price+currency merge as a unit; `methods` records contributors per snapshot.
- Heuristics check out-of-stock keywords BEFORE in-stock ones (sold-out pages still contain "add to cart" markup).
- `parsePrice` refuses free text without a currency marker — a model number must never become a price.
- Fixtures are synthetic pages in `tests/fixtures/`, loaded as miniflare Text modules via plain `.html` imports (workerd has no fs).
- **Gotcha**: vitest-pool-workers can't load Vite `?raw` imports (appends its own `?mf_vitest_force=Text` suffix); fixtures load via miniflare `modulesRules` Text modules + plain `.html` imports instead.

### 1.3 Checker + cron (2026-07-09)
- `checkProduct`: fetch → extract → snapshot → `decideAlerts(prevOk, inserted, consecutiveFailures)` → Discord. Baseline read BEFORE insert; comparisons use the latest *ok* snapshot so transient errors can't swallow alerts (spec refinement).
- `runAllChecks` loops sequentially (the polite stagger) and try/catches per product.
- Cron wired via `scheduled` handler + `ctx.waitUntil`; schedule lives in wrangler.toml (`*/30 * * * *`).

### 1.4 REST API + admin auth (2026-07-09)
- Read endpoints public (portfolio demo); writes behind `Authorization: Bearer <ADMIN_PASSWORD>` middleware. `/api/login` just validates the password for the UI.
- `/api/test-check` fetches + extracts with zero DB writes — powers the add-form preview.
- Local secrets in `.dev.vars` (git-ignored).

## Phase 2: Dashboard (2026-07-08 → )

### 2.1 React scaffold + product list (2026-07-09)
- Vite/React app in `web/` (own package.json); built `web/dist` served by the Worker via `[assets]` with `run_worker_first = ["/api/*"]` and SPA fallback.
- Hash routing (`#/`, `#/add`, `#/product/<id>`) — no router dependency. Zero-dependency SVG sparkline.
- Gotcha: fresh clones must `npm run build:web` before `npm test` once assets are configured.

### 2.2 Add-product + detail views (2026-07-09)
- Add form gates Save behind a test-check preview (uses `/api/test-check`, zero DB writes).
- Detail: zero-dependency SVG price chart + stock strip (green/red/gray per check), last-20 check log with extraction methods, admin actions (check now / pause / delete).

### 2.3 Whole-branch review & hardening (2026-07-09)
- Full-branch code review after all 16 build tasks: verdict "merge with fixes"; both fixes landed and re-approved (80 tests green).
- `normalizeCurrency()` added in `src/money.ts` and applied in all three structured extraction strategies — page-provided currency must match ISO 4217 shape (`/^[A-Z]{3}$/`) or it's stored as unknown; both `formatPrice` implementations (worker + web) got try/catch fallbacks so a bad code can never crash the dashboard or drop a Discord alert via `Intl.NumberFormat` RangeError.
- Snapshots API `?limit` now clamped to 1–1000 (negative values previously reached SQLite as unbounded `LIMIT -1`).
- Deferred as post-deploy polish: test for `runAllChecks`' per-product catch, `price_rise` Discord formatting test, ProductDetail error-state keeping the view visible, React error boundary around routes.
- Local secrets file renamed `.dev.vars` → `.env` (user preference; wrangler 4.x reads `.env` natively). `.gitignore` covers both.

### 2.4 Whole-app login gate + username auth (2026-07-09)
- **Design change**: the read side is no longer public. Original design left GET
  endpoints open as a portfolio demo; the app is now fully private — only an
  authenticated operator can view watched products, add them, or run a check.
- Backend: a single `api.use('*', adminOnly)` after `/login` gates every `/api/*`
  route; inline per-route `adminOnly` removed as redundant. `/api/health` stays public
  (registered in `app.ts` outside the router) for uptime checks.
- **Auth is username + password** (not password-only). Credentials travel as HTTP
  Basic auth (`Basic base64(username:password)`); `adminOnly` decodes and checks both
  against `ADMIN_USERNAME` / `ADMIN_PASSWORD`. `/login` validates both too. New secret
  `ADMIN_USERNAME` added to `Env` and the vitest bindings (`test-user`).
- Frontend: replaced the inline header login bar with a full-page `Login` component
  (username + password fields). When logged out, only the login screen renders.
  Credentials are stored in localStorage as JSON under `stock-checker-admin`;
  `web/src/api.ts` sends them as Basic auth and clears them + reloads on any 401,
  bouncing back to login if they were rotated.
- Tests: login rejects wrong username, wrong password, and missing username; protected
  reads/writes 401 without valid credentials; valid-user/wrong-password is rejected;
  health stays 200 (83 tests green).
- Docs updated: ARCHITECTURE trade-off #2 + secrets list, README (EN/JA) feature line
  and env-var table, and `local_setup.sh` seeds `ADMIN_USERNAME=admin` in fresh `.env`.

### 2.5 Light/dark theme + EN/JA language switch (2026-07-11)
- Dashboard restyled onto CSS custom-property tokens using the same palette and
  pill-toggle design as the portfolio site (minpyaythein.dev) — a `dark` class on
  `<html>` swaps the tokens, so components never name colors.
- **Theme** (`web/src/theme.ts`): light / dark / system model. An explicit pick
  persists in localStorage (`stock-checker-theme`); without one the OS preference is
  followed live via `matchMedia`. An inline script in `index.html` applies the class
  before first paint (no flash). Toggle = sun/moon pill group.
- **i18n** (`web/src/i18n.tsx`): zero-dependency React context with a typed `t(key)`
  dictionary (EN + JA), persisted in localStorage (`stock-checker-lang`), defaulting
  from `navigator.language`. EN/JA pill toggle next to the theme toggle; both appear
  in the app header and on the login screen. Dates/prices format via locale-aware
  `Intl` in `web/src/format.ts`.
- Deliberate non-translations: product names/URLs (user data renders as stored) and
  the add-form preview's field labels (they mirror the extractor's field names).
- Frontend-only change: worker untouched, 83 tests still green, web build clean.
- Follow-up (same day): the login screen now renders the same header as the app
  (title left, toggles rightmost), replacing the viewport-fixed toggle corner, and the
  app nav was reordered so the toggles sit rightmost there too — the toggles occupy
  the exact same position before and after logging in.
- Follow-up (same day): the add-form's Save button no longer disables silently.
  Save (and Test check) stay enabled; clicking with a missing prerequisite shows a
  translated warning instead (name required / URL required / run a test check first),
  which clears as soon as the cause is fixed. The test-check gate itself is unchanged —
  editing the URL still resets the preview, so Save always matches a seen preview.

### 2.6 Sortable product list (2026-07-11)

- Column headers (Product / Price / Stock / Last checked) are now click-to-sort
  buttons: first click sorts ascending, second flips. The active column shows a ▲/▼
  arrow and sets `aria-sort`; the choice persists in localStorage
  (`stock-checker-sort`). No stored sort = the API's original order.
- Frontend-only (client-side sort of the already-joined list rows); rows with no
  data for the active column sink to the bottom in either direction; names compare
  locale-aware. Drag-and-drop manual ordering was considered and deliberately
  skipped — it needs a `sort_order` migration + reorder API for marginal gain on a
  small private list; column sorting covers the practical need.

### 2.7 20-product cap on the watch list (2026-07-11)

- `POST /api/products` now returns 409 once 20 products exist (`MAX_PRODUCTS` in
  `src/api.ts`; count via `countProducts` in `src/db.ts`). Rationale: every product is
  one outbound fetch per 30-minute cron tick, so the cap protects the free-tier check
  budget. Paused products hold a slot; deleting frees one.
- Server-enforced only — the add form already surfaces API error messages, so no
  frontend change was needed. Covered by an API test (84 tests green). README (EN/JA)
  notes the cap in the $0-hosting bullet.

---

## Phase 3: Alert redesign + check schedule (2026-07-11)

### 3.1 Buying-focused alert rules
- **Design change** (user request): alerts are for *buying*, not observing. New rules in
  `src/alerts.ts` (`decideAlerts(ctx)` — still pure, now takes a context object):
  - **In stock 🎉** — fires on the out→in transition, then at most one reminder per 24h
    while it stays in stock. A manual "Check now" always pings when in stock.
  - **Price 📉** — only with a user-set target price (`products.target_price` +
    `target_currency`, set on the add form or detail page): fires when the checked price
    is ≤ target in the same currency, on the crossing and then at most once per 24h.
    **Price rises never ping** (removed `price_rise`).
  - **Broken check ⚠️** — unchanged (once at exactly 3 consecutive failures).
- Migration `0002`: products gain `target_price`, `target_currency`,
  `stock_notified_at`, `price_notified_at` (the 24h reminder clocks, stamped after each
  webhook attempt); plus a `settings` key/value table.
- Targets travel as integer minor units + ISO currency (same discipline as snapshots);
  the web UI converts display↔minor using the preview/latest-snapshot currency and
  refuses to set a target when no currency is known.

### 3.2 User-configurable check schedule (JST)
- New settings page (`#/settings`, gear icon in the header): interval (15 min–24 h in
  the UI), active hours, and weekdays — all JST (UTC+9, no DST).
- Cloudflare crons can't change at runtime, so wrangler.toml now fires `*/15 * * * *`
  and `src/schedule.ts` `shouldRunNow()` gates each tick: JST weekday → JST window
  (start ≤ t < end, wrapping past midnight when start > end; end `24:00` = end of day)
  → interval alignment from JST midnight. Default = old behavior (30 min, all day,
  every day). Schedule stored as JSON in `settings` via `GET/PUT /api/schedule`.
- Dev gotcha: `/__scheduled?cron=manual` (any non-production cron spec) bypasses the
  gate so local manual triggers always run.
- 110 tests green (was 84): new alert-rule matrix, JST schedule math incl. rollover and
  wrap windows, target CRUD + validation, schedule endpoints, reminder-stamp checks.

### 3.3 Per-kind Discord channels (2026-07-11)
- One Discord channel (webhook) per alert kind, replacing the single
  `DISCORD_WEBHOOK_URL`: `DISCORD_WEBHOOK_STOCK` 🎉 / `DISCORD_WEBHOOK_PRICE` 📉 /
  `DISCORD_WEBHOOK_ERROR` ⚠️. Routing in `src/discord.ts` (`webhookFor` +
  `dispatchAlerts`, one POST per channel per product check).
- Each webhook is optional: unset silently disables that kind, and the 24h reminder
  clocks are stamped only for alerts whose channel exists — so configuring a channel
  later starts alerts fresh instead of thinking they were already sent.
- `local_setup.sh` seeds the three vars in fresh `.env` files; README (EN/JA) env
  tables, ARCHITECTURE and CLAUDE.md secrets sections updated. 112 tests green.

### 3.4 "Clean SaaS" UI redesign from a Claude Design mock (2026-07-12)
- Whole dashboard restyled to a mock designed in Claude Design (claude.ai/design)
  and pulled in via the DesignSync tool, iterated over three mock revisions. The
  mock's hardcoded hex colors were all mapped to the existing CSS custom-property
  tokens (with a derived dark palette), so light/dark both come from one implementation.
- Typography: Instrument Sans (UI) + IBM Plex Mono (prices, timestamps, axis labels)
  via Google Fonts. New logo: navy rounded square + white cube (`Brand` component,
  shared by app header and login), with a matching SVG favicon in `web/public/`.
- Shell: full-width page with a sticky, blur-backed top bar; the old logout button
  and settings gear became an account menu (username + initials avatar → Check
  schedule / Log out). Content column centered at 960px.
- Detail page: price hero with change chip ("▼ ¥500 vs previous check", "% below
  highest seen"), stat cards (lowest/highest/average/in-stock rate over loaded
  history), 7D/30D/90D price chart with out-of-stock shading and dashed alert line,
  price-alert card with currency-symbol input, and a real delete-confirmation modal
  (spinner while deleting) replacing `window.confirm`.
- Settings page: live schedule-summary banner ("Checks every 30 min · all day ·
  every day."), styled interval select, All-day pill, Every day/Weekdays/Weekends
  presets, Mon–Sun toggle pills.
- Deliberate deviations from the mock: no "5 min" interval (cron floor is 15 min),
  stat labels say "seen" instead of the mock's fake "90-day" claims, currency symbol
  from `Intl.NumberFormat` instead of hardcoded ¥, "Administrator" instead of an
  email in the account menu (single-admin app). Copy tweaks: "Pause checks" /
  "Resume checks". All new strings in EN + JA.

### 3.5 Read-only guest mode (2026-07-14)
- The dashboard is now browsable without logging in, so the live deployment doubles
  as a shareable portfolio demo (recruiters don't email for credentials). Designed in
  Claude Design first, then applied from the mock.
- Backend: one middleware rule in `src/api.ts` — GET `/api/*` routes are public,
  every other method still goes through `adminOnly`. "Check now" and "test check"
  stay admin-only on purpose: they make the server fetch URLs and spend the free-tier
  check budget. Tests updated: public reads return 200 without credentials, writes
  and check triggers still 401.
- Frontend: login became its own `#/login` route — a standalone centered page
  (logo + "Sign in to Stock Checker") with an "or — Continue as guest" button.
  Guests see a "Read-only preview" banner on every page, a Log in + Check schedule
  header instead of the account menu, no add/pause/delete/check controls, a
  "Log in to set an alert" button on the alert card, and the schedule as read-only
  rows with a lock note. `#/add` is the only page that forces the login screen.
- Login keeps the theme/language pill toggles, floated to the page's top-right
  (added to the mock in a follow-up revision).
- Deliberate deviations from the mock: the Admin/Guest "Preview as" floating
  switcher was mock-only scaffolding and not built, and the account menu keeps
  "Administrator" instead of the mock's email. All new strings in EN + JA.

### 3.6 Card-grid product list + view transitions (2026-07-15)
- The product list went from a sortable table to the mock's card grid
  (`auto-fill, minmax(322px, 1fr)`, page column widened to 1080px): each card is
  one product — name + short URL, status pill, mono price with a change chip vs
  the previous check, a gradient sparkline colored by the latest move (green =
  just dropped, red = rose, gray = flat), and a footer with the last-checked
  time plus a bell + target when a price alert is set. Page head: "Tracked
  products" with a live "{n} products monitored · {n} in stock right now" line.
- The table's column sorting (and its localStorage preference) was dropped with
  the table — the mock has no sort UI and the 20-product cap keeps the grid
  scannable without it.
- Every view now fades up on navigation (0.19 s `fade-up`, `.view-anim` on each
  page root; the sticky header stays put — ours persists across routes instead
  of re-rendering per view like the mock's).
- Guest header: a ghost "Check schedule" button + primary "Log in" (the
  schedule button hides on the settings page itself — you're already there;
  a mock follow-up restored it after briefly dropping it). The mock's button
  order differs between views; ours is consistently schedule-then-login.
  The guest banner on the list says "…edit alerts", elsewhere "…edit the
  schedule", matching the mock's per-view copy.

### 3.7 Local secrets consolidated to `.dev.vars` (2026-07-16)
- Both `.env` and `.dev.vars` had accumulated locally, and wrangler silently
  ignores `.env` whenever `.dev.vars` exists — so edits to `.env` did nothing.
  Deleted `.env`; `.dev.vars` (wrangler's local-secrets file) is now the single
  source for local secrets. `local_setup.sh`, both READMEs, ARCHITECTURE.md,
  and CLAUDE.md updated to match. Earlier entries mentioning `.env` describe
  the setup as it was then.

---

## Phase 4: Deployment (2026-07-16)

### 4.1 First production deploy

- Live at **https://stock-checker.minpyaythein.dev** — the dashboard doubles
  as the public read-only demo (guest mode).
- Steps: created the production D1 `stock-checker` (Cloudflare dashboard), replaced
  the `local-placeholder` `database_id` in `wrangler.toml` with the real one, applied
  both migrations with `--remote`, set the five Worker secrets (`wrangler secret put`,
  values reused from `.dev.vars` — the admin password there was already a strong
  random one), then `npm run deploy`. Cron trigger `*/15 * * * *` registered on deploy.
- Verified live: `GET /api/health` → `{"ok":true}`, `GET /api/products` → `[]`
  (remote D1 answering), `/` serves the dashboard.

### 4.2 Custom domain (2026-07-16)

- `minpyaythein.dev` (Porkbun-registered, portfolio on Vercel) moved its DNS to a
  free Cloudflare zone: the two Vercel records (apex `A` + `www` CNAME) were
  recreated **DNS-only** (grey cloud — proxying them would put Cloudflare in front
  of Vercel and break its TLS), then nameservers swapped at Porkbun. Zero portfolio
  downtime — identical records, different servers answering.
- Worker attached via `routes = [{ pattern = "stock-checker.minpyaythein.dev",
  custom_domain = true }]` in `wrangler.toml`; Cloudflare creates the DNS record and
  TLS cert on deploy. Attaching a route **disables the workers.dev URL by default** —
  kept that way on purpose: one canonical URL.
- Why a custom domain at all: workers.dev hostnames can't carry zone WAF rules; the
  planned free rate-limiting rule (edge-side brute-force defense for Basic auth)
  needs the zone. That rule is the remaining follow-up.

### 4.3 CI: push-to-main auto-deploy (2026-07-16)

- `.github/workflows/deploy.yml`: on every push to `main` (or manual dispatch) —
  install root + `web/` deps, `npm test`, `wrangler d1 migrations apply --remote`
  (idempotent; picks up any new migration files), then `npm run deploy`.
- Chose GitHub Actions over Cloudflare's dashboard Git integration so the pipeline
  itself is versioned code in the repo. Auth is a scoped API token
  (`CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` GitHub repo secrets) — the
  Worker's runtime secrets are untouched by deploys.
- Dormant until the feature branch merges to `main` and the two repo secrets are
  added; manual `npm run deploy` keeps working regardless.

### 4.4 Edge rate-limiting rule (2026-07-17)

- The planned WAF rule is live on the `minpyaythein.dev` zone (free plan includes
  exactly one rate-limiting rule): URI path starts with `/api/`, more than 30
  requests per 10 s from one IP → block. Blocked requests never reach the Worker,
  so this also shields the free tier's request quota — the defense in-Worker
  throttling can't provide.
- This completes the auth threat model documented in ARCHITECTURE.md §8: long
  random password makes brute force mathematically irrelevant; the edge rule
  makes it expensive to even try.

### 4.5 Merged to main; CI's first runs (2026-07-17)

- `feature/stock-checker-v1` merged to `main` (113/113 tests green before and
  after) — all 17 planned tasks complete. The push activated the deploy workflow,
  whose first two runs caught real environment drift:
  1. the Workers vitest pool needs `web/dist` to exist (wrangler.toml declares it
     as the assets dir) — fresh checkouts don't have it, so CI builds the web
     bundle before testing;
  2. wrangler's Node floor is 22, not the 20 the workflow (and READMEs) assumed.
- Third run fully green: build → test → migrations → deploy. Docs-only pushes
  (`**.md`, `docs/**`) no longer trigger deploys via `paths-ignore`.

---

## Frozen facts (keep consistent everywhere)

- Project name: **Stock Checker**.
- Check cadence: **user-scheduled, default every 30 minutes** (underlying cron fires
  every 15 min — the finest setting — and `src/schedule.ts` gates each tick; JST).
- Watch list cap: **20 products** (`MAX_PRODUCTS` in `src/api.ts`).
- Prices stored as **integer minor units** + separate ISO 4217 currency column.
- `null` means **unknown, never guessed** — across DB, API, and UI.
- Monthly hosting cost target: **$0** (AI costs, when enabled later, are the only exception).
