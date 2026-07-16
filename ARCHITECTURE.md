# How Stock Checker Works — interview-prep cheat sheet

A plain-English tour of the design and the reasoning behind it, written so it can be
defended out loud. `README.md` is the setup/usage companion; this file is the "explain
it to an interviewer" one.

> **Status note (2026-07-16):** v1 is implemented and live on Cloudflare's free tier
> at https://stock-checker.minpyaythein.dev. The "Key parts in code" section
> is still to be filled with real snippets from the shipped code.

---

## 1. The 30-second pitch

> "It's a product watcher that tracks stock and price for *any* product URL — no
> per-site scrapers. A Cloudflare Worker checks on a user-set schedule (interval,
> JST hours, weekdays — the cron itself fires every 15 minutes and the schedule gates
> each tick), a layered extractor pulls structured data (JSON-LD, OpenGraph, microdata,
> then heuristics) out of raw HTML, every check is an immutable snapshot in D1, and
> Discord gets pinged when an item is in stock or at the user's target price. The whole
> thing costs $0 a month, and the extraction pipeline is shaped so an AI fallback can be
> flipped on later — paying for the LLM only on pages the heuristics can't read."

---

## 2. Stack — and *why* each piece

| Layer | Choice | Why I picked it |
|---|---|---|
| Runtime / hosting | Cloudflare Workers (free tier) | The only mainstream free tier with *real* scheduled jobs (30-min cron). Vercel Hobby caps cron at once per day; that kills a watcher. One platform serves API + cron + static UI. |
| Web framework | Hono | Workers-native, tiny, TypeScript-first. Express-style ergonomics without Node baggage on the edge. |
| Database | Cloudflare D1 (SQLite) | Free, zero ops, and history queries are plain SQL. Same platform as the Worker — no cross-service auth. |
| Frontend | React + Vite as Worker static assets | Recognizable portfolio stack; served by the same Worker so there is exactly one deploy. Deliberately zero runtime dependencies beyond React: hash routing, hand-rolled EN/JA i18n context, and a CSS-custom-property light/dark theme instead of libraries. |
| Alerts | Discord webhook | One HTTP POST, no API key, no OAuth. The cheapest reliable notification channel that exists. |
| Tests | Vitest + Workers test pool | Runs the Worker + local D1 in-process; integration tests without deploying. |

**Common follow-ups:**
- *"Why Workers over a VPS?"* → A VPS is either paid or a maintenance chore; Workers'
  free tier covers cron + hosting + DB with zero ops.
- *"Why not headless browser scraping?"* → Not available on the free tier, and mostly
  unnecessary: e-commerce pages embed structured product data in raw HTML for SEO. The
  gap (JS-only pages) is exactly where the planned AI fallback slots in.
- *"Why D1/SQLite over Postgres?"* → Single-writer append-mostly workload, tiny scale,
  same platform. Postgres would add a second service for no benefit.

---

## 3. The big idea: the snapshot table is the single source of truth

Every check appends one immutable snapshot row. There is no mutable "current state"
column anywhere — current state *is* the latest snapshot, history *is* the table, and
alerting *is* a pure function over the latest two rows plus the user's target price.
Unknown is stored as `null`, never guessed.

```
 cron tick (15 min) ──► schedule gate (interval / JST hours / weekdays)
      │  for each active product (if the tick passes)
      ▼
   fetch(url) ──► extract(html) ──► INSERT snapshot
                                        │
                    alert rules: latest two snapshots + target price
                                        │
                     ┌──────────────────┴─────────────────┐
                     ▼                                    ▼
             alert condition met                     nothing due
           (in stock / ≤ target)                     do nothing
                     │
                     ▼
             Discord webhook
```

Corollaries that fall out for free: the dashboard chart is `SELECT * FROM snapshots`,
"is extraction degrading on this site?" is a query over `extraction_method`, and there
is no cache-invalidation problem because nothing is ever updated in place.

---

## 4. Check lifecycle (one product, one tick)

```
[1] Cron Trigger fires the Worker's scheduled handler.
[2] Handler loads active products from D1; requests are staggered (polite scraping).
[3] Fetcher GETs the product URL — browser-like User-Agent, 10 s timeout, redirects
    followed. Failure → snapshot(status = fetch_error) and stop here.
[4] Extractor (pure function) runs the strategy pipeline over the HTML:
    JSON-LD → OpenGraph/meta → microdata → heuristic scan (EN + JA keywords).
    Each strategy contributes partial data; earlier strategies win conflicts.
    Nothing found → snapshot(status = no_data).
[5] Snapshot appended to D1 with price (minor units), currency, in_stock,
    extraction methods used.
[6] Alert rules look at this snapshot, the previous ok one, the product's target
    price, and when each alert kind last fired:
    - in stock: on the out→in transition, then at most one reminder per 24 h while
      it stays in stock; a manual "Check now" always pings when in stock;
    - price: only if the user set a target — fires when price ≤ target (same
      currency), on the crossing and then at most once per 24 h; rises are silent;
    - broken check: once, at exactly the 3rd consecutive failure.
[7] Matching rule → one Discord webhook POST, then the per-kind "last notified"
    timestamp is stamped so the 24 h reminder clock stays honest.
```

---

## 5. Key parts in code

*To be filled with real snippets as implementation lands. Planned highlights:*

- **`extract(html, url)`** — the pure extraction pipeline (the testable heart).
- **Alert decision** — pure function from `(previous, current)` snapshots to alerts.
- **Scheduled handler** — the cron entry point wiring fetch → extract → store → alert.

---

## 6. Configuration

- **`wrangler.toml`** — the underlying cron (`*/15 * * * *` — the finest check
  granularity), D1 binding, static assets. The *effective* schedule (interval, JST
  hours, weekdays) lives in the D1 `settings` table, is edited from the dashboard's
  settings page, and gates each cron tick in the scheduled handler — Cloudflare crons
  can't be changed at runtime, so the Worker skips ticks instead.
- **Worker secrets** — `ADMIN_USERNAME` + `ADMIN_PASSWORD` (together gate every write
  on `/api/*` — reads are public for guest mode), plus one Discord webhook per alert
  channel:
  `DISCORD_WEBHOOK_STOCK` / `DISCORD_WEBHOOK_PRICE` / `DISCORD_WEBHOOK_ERROR` (each
  optional — an unset webhook disables that alert kind, and its 24 h reminder clock is
  only stamped on kinds that were actually sent).
  Local dev uses `.dev.vars` (git-ignored; wrangler loads it for `wrangler dev` and it
  takes precedence over any `.env` file, so it's the single local-secrets file).
- **Future flag** — `AI_EXTRACT_ENABLED` + API key secret, unset in v1.

---

## 7. Likely interview Q&A — quick-fire

| Question | One-line answer |
|---|---|
| "How does it work on sites you've never seen?" | Layered extraction: structured data first (JSON-LD/OG/microdata, which most shops ship for SEO), heuristics last; every snapshot records which layer hit. |
| "What about JS-rendered pages?" | Out of scope for v1 — recorded as `no_data`, visible in the UI; the planned AI fallback (and its cost) targets exactly those pages. |
| "Why store price as an integer?" | Minor units (cents/yen) avoid float rounding; currency is a separate column. |
| "How do you avoid alert spam?" | Transitions ping immediately (restock, price crossing the user's target); steady states remind at most once per 24 h via per-kind "last notified" timestamps; price rises never ping; failure warnings fire once after 3 consecutive errors, then go quiet. |
| "How is it tested?" | The extractor is a pure function fed fixture HTML from real product pages; alert logic is pure too; API/cron get integration tests on the Workers test pool with local D1. |
| "Is scraping OK here?" | At most one request per product per 15 min (default 30) with an honest UA — far below human browsing rates; it watches, never buys. |

---

## 8. The honest trade-offs (say these *before* you're asked)

1. **No headless browser** — JS-only pages can't be read in v1. Fine because most
   shops embed structured data server-side; upgrade path is the flag-gated AI extractor
   (or Cloudflare Browser Rendering if it ever fits the budget).
2. **Single admin account, no user database** — it's a single-operator tool. One
   username + password (sent as HTTP Basic auth) gates every write: the `adminOnly`
   middleware validates both credentials on every non-GET `/api/*` route except
   `/login` (`/health` stays public for uptime checks). GET routes are public on
   purpose — the dashboard doubles as a shareable read-only demo (recruiters, friends),
   and the watch list is curated knowing it's visible. The two POSTs that make the
   server fetch URLs ("check now", "test check") are writes, so guests can't spend the
   free-tier check budget. At scale: real auth (e.g. Cloudflare Access).
3. **No retry queue** — a failed check just waits for the next tick. Acceptable because
   the next scheduled tick is the product's own heartbeat; a queue would add
   complexity with no user-visible benefit.
4. **Heuristic extraction is probabilistic** — it will misread some pages. Mitigated by
   the test-check preview before saving, `null`-means-unknown discipline, and per-snapshot
   method tracking that shows exactly where it's weak.
5. **No CAPTCHA/Turnstile on the login form — deliberately.** Auth is stateless Basic
   auth validated on *every* write request, so the login form is not the only
   credential surface; a widget there would be security theater. The real defenses are
   a long random password (makes brute force mathematically irrelevant) and an edge
   rate-limiting rule (live on the zone: >30 requests to `/api/*` per 10 s from one
   IP → blocked at the WAF) — which also protects the free tier's 100k
   requests/day quota from bot noise, something in-Worker throttling can't do (the
   request has already counted by the time Worker code runs). Turnstile becomes worth
   revisiting only if auth ever moves to sessions/tokens.
