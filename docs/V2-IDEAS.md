# Stock Checker v2 — Feature Ideas

Backlog of recommended features for a future v2, written 2026-07-17 right after v1
shipped (live at https://stock-checker.minpyaythein.dev). Nothing here is committed
work — it's a menu to pick from later. Each idea notes why it's worth doing, roughly
how it fits the existing architecture, and what it costs (the v1 constraint of $0
hosting still applies; AI usage is the one allowed paid exception, per the original
spec `docs/superpowers/specs/2026-07-08-stock-checker-design.md`).

## AI-powered features

### 1. AI extraction fallback ⭐ (the planned one)

The upgrade path v1 was explicitly designed for (spec §"AI upgrade path"). The
extraction pipeline in `src/extract/index.ts` is an ordered list of strategies
(JSON-LD → meta tags → microdata → heuristics); v2 appends one more: `aiExtract`,
which sends stripped page text to Claude Haiku **only when** every heuristic strategy
returns nothing.

- **Why:** turns "this site doesn't publish structured data" from a dead end into a
  working watch. The `method` column on snapshots already shows exactly which
  products would benefit.
- **Cost control:** flag-gated per deployment (secret `ANTHROPIC_API_KEY` absent =
  feature off); strip HTML to text before sending (10–50× fewer tokens); cap AI calls
  per day; never call AI when a cheaper strategy succeeded.
- **Effort:** small — one new file in `src/extract/`, one pipeline entry, tests with
  a mocked API.

### 2. Self-healing selectors (AI teaches the cheap path)

When `aiExtract` succeeds, ask the model to also return *where* it found the data
(CSS selector or nearby text pattern) and store that per-domain in D1. Next checks
try the stored selector first — free — and only re-ask the AI when the selector stops
matching (site redesign).

- **Why:** the AI cost curve bends toward zero per product over time. Strong
  portfolio talking point: "AI as a compiler, not a runtime dependency."
- **Effort:** medium — new D1 table (`domain_hints`), one strategy that consumes it,
  invalidation logic.

### 3. Smart alert context

Enrich Discord alerts with one AI-written sentence of context from the price history
already in D1: "¥12,800 is the lowest this product has been in the 90 days you've
watched it."

- **Why:** turns raw numbers into a buy/wait signal — the actual question the user has.
- **Cheaper variant (no AI):** compute "lowest in N days" / "% below average" in SQL
  and template it. Do this first; add AI phrasing only if it earns its cost.
- **Effort:** small for the SQL variant, small+ for the AI phrasing.

### 4. Paste-a-URL product add

On the add form, fetch the URL once and pre-fill the product name (and maybe a
suggested target price from the current price). Heuristics can grab `og:title` for
free; AI cleans up messy titles ("【送料無料】★限定★ Widget Pro 128GB 黒" → "Widget
Pro 128GB, black").

- **Why:** best effort-to-delight ratio on the dashboard side.
- **Effort:** small — reuses the existing "test check" endpoint's fetch.

## Non-AI features

### 5. Multi-store per product

One product, several URLs (same item at different shops). Cheapest in-stock offer
wins; alert says which store.

- **Why:** matches how people actually shop for restocks; makes the price chart a
  comparison chart.
- **Watch out:** schema change (products → offers 1:N) touches nearly every layer —
  this is the biggest item here. Check-count budget: N URLs = N fetches per cycle,
  so the 20-product cap logic needs rethinking (cap total URLs instead).
- **Effort:** large.

### 6. Price-history retention pruning

Snapshots grow forever. A cron step that thins old data (e.g. keep every check for
30 days, then one per day) keeps D1 free-tier storage (5 GB) a non-issue permanently.

- **Why:** cheap insurance; also a nice "designed for longevity" line in the README.
- **Effort:** small — one SQL delete with a window function, run inside the existing
  cron.

### 7. More notification channels

Discord is one webhook away from being pluggable: an `AlertSink` interface with
Discord as the first implementation, then ntfy.sh (free push to phone, no account) or
Telegram bot as the second.

- **Why:** ntfy gives real mobile push for $0 — arguably more useful than Discord for
  "buy it now" alerts.
- **Effort:** medium — refactor `src/discord.ts` behind an interface, add one sink.

### 8. All-time-low / percent-drop alert rules

Today the only price trigger is "≤ target price". Add optional rules per product:
"alert on all-time low" and "alert on ≥X% drop vs 30-day average" — pure SQL over
snapshots, no new data collected.

- **Why:** useful even when you don't know what a good target price is; pairs with
  idea 3.
- **Effort:** small–medium (schema: two nullable columns; alert logic additions).

### 9. JS-rendered pages via Browser Rendering

Some shops render price/stock client-side, so plain `fetch` sees an empty shell.
Cloudflare's Browser Rendering API can screenshot/HTML-dump a real headless browser.
Flag it per-product ("needs browser") and route those checks through it.

- **Why:** unlocks the sites the current fetcher fundamentally can't read.
- **Watch out:** verify current free-plan limits before building — Browser Rendering
  quotas are per-day and tight; this may only be viable for a couple of products.
- **Effort:** medium.

### 10. CSV/JSON export

One authenticated endpoint that streams a product's snapshot history as CSV.

- **Why:** trivially small, and makes the data feel owned rather than trapped.
- **Effort:** tiny.

## Suggested pick order

1. **#1 AI extraction fallback** — the architecture was built for it; highest
   portfolio value per hour.
2. **#3 (SQL variant) + #8** — better alerts from data already collected, zero new
   dependencies.
3. **#4 paste-a-URL add** — small UX win.
4. **#2 self-healing selectors** — the flashy follow-up once #1 is live.
5. **#6 pruning** — whenever convenient; small and standalone.

Bigger swings (#5 multi-store, #9 browser rendering) deserve their own
brainstorm/spec cycle before any code, same as v1 did.
