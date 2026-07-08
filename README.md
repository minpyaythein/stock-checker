# Stock Checker — watch any product's stock & price, get pinged when it changes

<div align="center">

[![English](https://img.shields.io/badge/README-English-2563eb?style=for-the-badge)](README.md)
[![日本語](https://img.shields.io/badge/README-日本語-lightgrey?style=for-the-badge)](README.ja.md)

</div>

A self-hosted product watcher: give it a product name and any product-page URL, and it
tracks stock availability and price on a schedule, charts the history on a web
dashboard, and sends Discord alerts on restocks and price changes. Runs entirely on
Cloudflare's free tier.

> **Status:** in development — design approved 2026-07-08, implementation in progress.
> Sections below describe the intended usage and are updated as features land.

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
- **Discord alerts** — restock 🎉, price drop 📉, price rise 📈, and a one-time warning
  when a page stops being readable.
- **Test before you save** — the add-product form previews exactly what the extractor
  found on a URL before you commit to watching it.
- **$0 hosting** — Cloudflare Workers free tier: real 30-minute cron included.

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

**Prerequisites:** Node.js 20+, npm, a Cloudflare account (free), Wrangler CLI.

```bash
npm install
npm run dev       # local dev server via wrangler (http://localhost:8787)
npm test          # run the test suite
npm run deploy    # deploy to Cloudflare Workers
```

Before the first run, create the local D1 database and set your secrets (see below).

### Environment variables

Set as Worker secrets (`wrangler secret put <NAME>`) in production; use `.dev.vars`
locally.

| Variable | Required | Notes |
|---|---|---|
| `ADMIN_PASSWORD` | yes | Password for write operations (add/delete products). Server-only. |
| `DISCORD_WEBHOOK_URL` | yes | Webhook that receives stock/price alerts. Server-only. |

> `.dev.vars` is git-ignored — never commit real secrets.

---

## How the watching works

A product is just a name + URL. Every 30 minutes a cron job fetches each active
product's page and runs a generic extractor over the raw HTML (JSON-LD → meta tags →
microdata → heuristics). Each check appends an immutable **snapshot** (price, currency,
in-stock, extraction method) — the snapshot table is the single source of truth: current
state is the latest snapshot, history is all of them, and alerts come from comparing the
latest two. `null` always means "unknown", never a guess.

---

## Deployment

`npm run deploy` publishes the Worker (API + dashboard + cron) to Cloudflare. Configure
the D1 binding and cron schedule in `wrangler.toml`, secrets via `wrangler secret put`.
Free tier covers everything at this project's scale.

---

## Further docs

- `ARCHITECTURE.md` — how it works and why (the design, explained).
- `DEVELOPMENT_LOG.md` — dated record of what was built and why.
- `docs/superpowers/specs/` — approved design specs.
