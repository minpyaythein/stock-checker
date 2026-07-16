# Stock Checker — watch any product's stock & price, get pinged when it changes

<div align="center">

[![English](https://img.shields.io/badge/README-English-2563eb?style=for-the-badge)](README.md)
[![日本語](https://img.shields.io/badge/README-日本語-lightgrey?style=for-the-badge)](README.ja.md)

</div>

A self-hosted product watcher: give it a product name and any product-page URL, and it
tracks stock availability and price on a schedule you control, charts the history on a
web dashboard, and pings Discord when an item is in stock or at your target price. Runs
entirely on Cloudflare's free tier.

> **Status:** live — deployed to Cloudflare Workers on 2026-07-16.
> **Demo:** https://stock-checker.minpyaythein.dev — browse freely (read-only
> guest mode); changes need the admin login.

---

## Why I built this

I kept manually refreshing product pages to catch restocks and price drops, and wanted a
watcher that works on *any* site without writing a scraper per shop — while keeping
hosting at exactly $0. It's also a deliberate portfolio piece.

- **Generic web extraction** — pulling structured product data (JSON-LD, OpenGraph,
  microdata) out of arbitrary HTML instead of site-specific scrapers.
- **Serverless cron on the edge** — scheduled background jobs on Cloudflare Workers
  with D1, no server to run.
- **Designing for an AI upgrade** — an extraction pipeline shaped so an LLM fallback
  can be added later behind a flag, only paying for AI when heuristics fail.

---

## Features

- **Watch any product URL** — no per-site adapters; a generic extractor reads JSON-LD,
  meta tags, microdata, and falls back to heuristics (English + Japanese stock keywords).
- **Price & stock history** — every check is stored; the dashboard shows price charts
  and stock timelines per product.
- **Discord alerts, tuned for buying** — 🎉 when an item comes (back) in stock, with at
  most one reminder a day while it stays in stock; manual "Check now" always pings if
  it's in stock. 📉 when the price is at or below *your* per-product target (no target =
  no price pings; price rises are always silent). Plus a one-time ⚠️ when a page stops
  being readable.
- **Your check schedule** — pick the interval (15 min – 24 h), active hours (JST), and
  days of the week from the dashboard's settings page.
- **Test before you save** — the add-product form previews exactly what the extractor
  found on a URL before you commit to watching it.
- **Read-only guest mode** — the dashboard is browsable without logging in (products,
  charts, the check schedule), so the live app doubles as a shareable demo. Every
  change — adding or deleting products, running checks, price alerts, schedule edits —
  still requires the admin username + password.
- **Light/dark theme & English/Japanese UI** — pill toggles in the header; theme
  follows the OS until you pick, and both choices persist. The whole dashboard follows
  a "Clean SaaS" look (navy accent, Instrument Sans + IBM Plex Mono) built from a
  Claude Design mock. Product names always render as entered — user data is never
  translated.
- **$0 hosting** — Cloudflare Workers free tier: real scheduled checks down to every
  15 minutes. The watch list caps at 20 products to keep the free-tier check budget
  honest — delete one to add another.

---

## Tech stack

| Area | Choice |
|---|---|
| Runtime / hosting | [Cloudflare Workers](https://workers.cloudflare.com/) (free tier) + Cron Triggers |
| Web framework | [Hono](https://hono.dev/) |
| Language | TypeScript |
| Database | [Cloudflare D1](https://developers.cloudflare.com/d1/) (SQLite) |
| Frontend | React + [Vite](https://vitejs.dev/), served as Worker static assets |
| Alerts | Discord webhook |
| Tests | Vitest + Cloudflare Workers test pool |

---

## Getting started

**Prerequisites:** Node.js 22+ (wrangler's minimum), npm. A Cloudflare account is only needed to deploy — you can run everything locally without one.

**Quick start (local):**

```bash
./local_setup.sh   # installs deps, sets up a local .dev.vars + D1, starts the dev server
```

The script is idempotent (safe to re-run). It boots the API + dashboard at
http://localhost:8787 against a local SQLite database — nothing touches
Cloudflare. Log in with the `ADMIN_PASSWORD` from `.dev.vars` to add products.

**Manual commands:**

```bash
npm install
npm run dev       # local dev server via wrangler (http://localhost:8787)
npm test          # run the test suite
npm run deploy    # deploy to Cloudflare Workers
```

Running the commands by hand? Apply the local D1 migrations first
(`wrangler d1 migrations apply stock-checker --local`) and set your secrets (see below).

> **Note:** cron doesn't auto-fire under `wrangler dev`. Use a product's "check now"
> button, or trigger the scheduled handler manually:
> `curl "http://localhost:8787/__scheduled?cron=*/30+*+*+*+*"`.

### Environment variables

Set as Worker secrets (`wrangler secret put <NAME>`) in production; use `.dev.vars`
locally.

| Variable | Required | Notes |
|---|---|---|
| `ADMIN_USERNAME` | yes | Login username. Paired with `ADMIN_PASSWORD` to gate **every change** (viewing is public — guest mode). Server-only. |
| `ADMIN_PASSWORD` | yes | Login password — with the username, gates **every change** (adding, editing, deleting, running checks, schedule). Server-only. |
| `DISCORD_WEBHOOK_STOCK` | no | Webhook for the in-stock channel 🎉. Unset = no in-stock pings. Server-only. |
| `DISCORD_WEBHOOK_PRICE` | no | Webhook for the price-target channel 📉. Unset = no price pings. Server-only. |
| `DISCORD_WEBHOOK_ERROR` | no | Webhook for the broken-check channel ⚠️. Unset = no error pings. Server-only. |

> `.dev.vars` is git-ignored — never commit real secrets.

---

## How the watching works

A product is just a name + URL (plus an optional target price). On your schedule
(default: every 30 minutes, all day, every day) a cron job fetches each active
product's page and runs a generic extractor over the raw HTML (JSON-LD → meta tags →
microdata → heuristics). Each check appends an immutable **snapshot** (price, currency,
in-stock, extraction method) — the snapshot table is the single source of truth: current
state is the latest snapshot, history is all of them, and alerts come from the latest
snapshot, the one before it, and your target price. `null` always means "unknown",
never a guess.

---

## Deployment

First deploy (one-time setup):

1. `npx wrangler login`
2. Create the production database — `npx wrangler d1 create stock-checker` — and put
   the `database_id` it prints into `wrangler.toml`.
3. Apply the schema remotely: `npx wrangler d1 migrations apply stock-checker --remote`
4. Set the secrets from the table above: `npx wrangler secret put <NAME>` (each one
   prompts for the value).
5. `npm run deploy` — builds the dashboard and publishes the Worker (API + dashboard +
   cron trigger) in one go.

After that, shipping an update is just `npm run deploy` — or just pushing: a GitHub
Actions workflow (`.github/workflows/deploy.yml`) tests, applies pending D1 migrations,
and deploys on every push to `main`. It needs two repository secrets
(`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`); manual deploys keep working either
way. Free tier covers everything at this project's scale.

---

## Further docs

- `ARCHITECTURE.md` — how it works and why (the design, explained).
- `DEVELOPMENT_LOG.md` — dated record of what was built and why.
- `docs/superpowers/specs/` — approved design specs.
