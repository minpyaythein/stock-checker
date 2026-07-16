#!/usr/bin/env bash
#
# local_setup.sh — start Stock Checker locally, no Cloudflare account needed.
#
# What it does (all idempotent — safe to re-run):
#   1. checks Node.js is present
#   2. installs root + web/ dependencies (only if missing)
#   3. makes sure a local .dev.vars exists (secrets for the dev server)
#   4. applies D1 migrations to the LOCAL SQLite db (miniflare, not remote)
#   5. builds the dashboard and starts wrangler dev at http://localhost:8787
#
# Everything runs against a local miniflare D1 database under .wrangler/ —
# nothing touches your real Cloudflare account.

set -euo pipefail

# Always run from the project root (the dir this script lives in).
cd "$(dirname "$0")"

WRANGLER="./node_modules/.bin/wrangler"
PORT="${PORT:-8787}"

info()  { printf '\033[1;34m▶ %s\033[0m\n' "$1"; }
ok()    { printf '\033[1;32m✓ %s\033[0m\n' "$1"; }
warn()  { printf '\033[1;33m! %s\033[0m\n' "$1"; }
die()   { printf '\033[1;31m✗ %s\033[0m\n' "$1" >&2; exit 1; }

# 1. Node.js -----------------------------------------------------------------
command -v node >/dev/null 2>&1 || die "Node.js not found. Install Node 20+ and retry."
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 20 ] || warn "Node $(node -v) detected; this project targets Node 20+."
ok "Node $(node -v)"

# 2. Dependencies ------------------------------------------------------------
if [ ! -d node_modules ]; then
  info "Installing root dependencies…"
  npm install
else
  ok "Root dependencies already installed"
fi

if [ ! -d web/node_modules ]; then
  info "Installing dashboard (web/) dependencies…"
  npm --prefix web install
else
  ok "Dashboard dependencies already installed"
fi

# 3. Local secrets -----------------------------------------------------------
# .dev.vars is wrangler's local-secrets file. (It also takes precedence over
# any .env file, so this is the single place local secrets live.)
if [ ! -f .dev.vars ]; then
  warn ".dev.vars not found — creating one with dev defaults."
  warn "Edit it to add Discord webhook URLs if you want to test alerts."
  cat > .dev.vars <<'EOF'
# Local dev secrets — git-ignored, never commit real values.
ADMIN_USERNAME=admin
ADMIN_PASSWORD=dev-password
# One Discord webhook per alert channel (all optional — unset disables that kind):
DISCORD_WEBHOOK_STOCK=
DISCORD_WEBHOOK_PRICE=
DISCORD_WEBHOOK_ERROR=
EOF
  ok "Wrote .dev.vars (ADMIN_USERNAME=admin / ADMIN_PASSWORD=dev-password)"
else
  ok ".dev.vars present"
  if ! grep -q '^ADMIN_USERNAME=' .dev.vars; then
    warn "Your .dev.vars has no ADMIN_USERNAME — login now needs one."
    warn "Add a line like  ADMIN_USERNAME=admin  to your .dev.vars before logging in."
  fi
fi

# 4. Local D1 migrations -----------------------------------------------------
# Applies to the local miniflare SQLite store; safe to run every time
# (wrangler skips migrations already applied).
info "Applying D1 migrations to the local database…"
"$WRANGLER" d1 migrations apply stock-checker --local
ok "Local D1 up to date"

# 5. Start the dev server ----------------------------------------------------
info "Building dashboard and starting the dev server…"
echo
ok "Dashboard + API will be at http://localhost:${PORT}"
echo "   • Log in with the ADMIN_PASSWORD from .dev.vars to add/manage products."
echo "   • Press Ctrl+C to stop."
echo
# npm run dev = build:web + wrangler dev (serves API, dashboard, and cron).
exec npm run dev -- --port "$PORT"
