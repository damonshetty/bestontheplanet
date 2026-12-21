#!/bin/sh
# Build the static snapshot. Used by the Cloudflare Pages workflow.
# Indexing follows INDEXABLE_PATHS (code default: /, /methodology and /about).
# SITE_NOINDEX=all, force, true, on, or 1 forces every page noindex again.
# Postgres must already be accepting connections. PAYLOAD_SECRET, DATABASE_URL
# and SITE_URL must be set. Loopback SITE_URL values are rewritten to the
# public origin when that origin is not itself a loopback address.
set -eu

if [ -z "${DATABASE_URL:-}" ] || [ -z "${PAYLOAD_SECRET:-}" ] || [ -z "${SITE_URL:-}" ]; then
  echo "pages-snapshot: set DATABASE_URL, PAYLOAD_SECRET and SITE_URL." >&2
  exit 1
fi

SITE_URL=${SITE_URL%/}
export SITE_URL
# Gradual indexing. Unset the kill switch so only INDEXABLE_PATHS is indexable.
# The code default is /, /methodology and /about. Set SITE_NOINDEX=all to hide every page again.
unset SITE_NOINDEX
export BOTP_READONLY=on
export BOTP_ENABLED_SPORTS=chess,cricket
export BOTP_PUBLIC_RESULTS=off
export BOTP_PUBLIC_WIDGET=off
# Forecast pages are public in the static copy (Damon, 30 Nov 2026): model probabilities
# only, baked from repo files, with the disclaimer on every forecast page.
export BOTP_PUBLIC_FORECASTS=on
export BOTP_REVIEWER_CREDIT=off
export BOTP_STATIC_EXPORT=on
# Public GA4 measurement ID. Not a secret. Keep in step with PUBLIC_GA_MEASUREMENT_ID.
export NEXT_PUBLIC_GA_MEASUREMENT_ID="${NEXT_PUBLIC_GA_MEASUREMENT_ID:-G-FSCGZ4JW3H}"
export PAYLOAD_DB_PUSH=false
export DATABASE_SSL="${DATABASE_SSL:-false}"
export ADMIN_EMAIL="${ADMIN_EMAIL:-placeholder@example.com}"
export ADMIN_PASSWORD="${ADMIN_PASSWORD:-placeholder-admin-password-not-real}"
export OPERATOR_NAME="${OPERATOR_NAME:-PLACEHOLDER}"
export OPERATOR_EMAIL="${OPERATOR_EMAIL:-placeholder@example.com}"
export PORT="${PORT:-4317}"
export EXPORT_BASE_URL="${EXPORT_BASE_URL:-http://127.0.0.1:${PORT}}"
export NEXT_TELEMETRY_DISABLED=1

server_pid=""
static_pid=""
cleanup() {
  if [ -n "$static_pid" ]; then kill "$static_pid" 2>/dev/null || true; fi
  if [ -n "$server_pid" ]; then kill "$server_pid" 2>/dev/null || true; fi
}
trap cleanup EXIT

if [ "${PAGES_SKIP_DATA:-}" != "1" ]; then
  echo "pages-snapshot: migrating and loading licensed chess and cricket."
  npm run payload migrate
  npm run seed
  npm run clear-demo
  npm run import:licensed -- --enable --commit
  npm run recompute -- --category chess
  npm run recompute -- --category cricket
fi

if [ "${PAGES_SKIP_BUILD:-}" != "1" ]; then
  echo "pages-snapshot: building."
  npm run build
fi

if [ "${PAGES_SKIP_SERVER:-}" != "1" ]; then
  echo "pages-snapshot: starting the renderer on port ${PORT}."
  npm start > /tmp/pages-snapshot-server.log 2>&1 &
  server_pid=$!
  i=0
  until curl -fsS "${EXPORT_BASE_URL}/" >/dev/null 2>&1; do
    i=$((i + 1))
    if [ "$i" -gt 60 ]; then
      echo "pages-snapshot: the renderer did not become ready." >&2
      tail -40 /tmp/pages-snapshot-server.log >&2 || true
      exit 1
    fi
    sleep 2
  done
fi

echo "pages-snapshot: exporting with SITE_URL=${SITE_URL}."
npm run export:public

if [ ! -f static-export/404.html ]; then
  echo "pages-snapshot: static-export/404.html was not written." >&2
  exit 1
fi
if [ ! -f static-export/_headers ]; then
  echo "pages-snapshot: static-export/_headers was not written." >&2
  exit 1
fi

echo "pages-snapshot: smoking the snapshot."
npx tsx scripts/serve-static.ts static-export 4321 > /tmp/pages-snapshot-static.log 2>&1 &
static_pid=$!
# The first curl otherwise races tsx: run 47729330670 logged
# "Failed to connect to 127.0.0.1 port 4321" before the process had bound.
i=0
while ! grep -q "on http://127.0.0.1:4321" /tmp/pages-snapshot-static.log 2>/dev/null; do
  i=$((i + 1))
  if [ "$i" -gt 50 ]; then
    echo "pages-snapshot: the static server did not become ready." >&2
    tail -20 /tmp/pages-snapshot-static.log >&2 || true
    exit 1
  fi
  sleep 0.2
done
i=0
until curl -fsS -o /dev/null http://127.0.0.1:4321/; do
  i=$((i + 1))
  if [ "$i" -gt 30 ]; then
    echo "pages-snapshot: the static server did not become ready." >&2
    exit 1
  fi
  sleep 1
done
npm run smoke:launch -- --base-url http://127.0.0.1:4321 --mode static --static-dir static-export --require-public-origin
echo "pages-snapshot: ready in static-export/."
