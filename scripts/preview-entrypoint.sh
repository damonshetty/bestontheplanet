#!/bin/sh
# First boot of the local Docker preview. Safe to re-run: a finished init is skipped.
set -eu

state_dir=/var/lib/botp
secret_file=$state_dir/payload-secret
marker=$state_dir/preview-ready
lock=$state_dir/preview-init.lock

mkdir -p "$state_dir"

if [ -z "${PAYLOAD_SECRET:-}" ]; then
  if [ ! -s "$secret_file" ]; then
    node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64url'))" > "$secret_file"
    chmod 600 "$secret_file"
    echo "preview: generated a PAYLOAD_SECRET and stored it in the preview volume."
  else
    echo "preview: using the PAYLOAD_SECRET stored in the preview volume."
  fi
  PAYLOAD_SECRET=$(cat "$secret_file")
  export PAYLOAD_SECRET
else
  echo "preview: using PAYLOAD_SECRET from the environment."
fi

echo "preview: waiting for Postgres."
i=0
until pg_isready -h postgres -U "${POSTGRES_USER:-bestontheplanet}" -d "${POSTGRES_DB:-bestontheplanet}" >/dev/null 2>&1; do
  i=$((i + 1))
  if [ "$i" -gt 60 ]; then
    echo "preview: Postgres did not become ready." >&2
    exit 1
  fi
  sleep 2
done

if [ ! -f "$marker" ]; then
  if [ -f "$lock" ]; then
    echo "preview: the last init did not finish. Wipe and start again:" >&2
    echo "  docker compose -f docker-compose.preview.yml down -v" >&2
    # Stay up so the log remains visible instead of restarting in a loop.
    sleep infinity
  fi
  touch "$lock"
  echo "preview: migrating."
  npm run payload migrate
  echo "preview: seeding, then clearing the demonstration."
  npm run seed
  npm run clear-demo
  echo "preview: importing licensed chess and cricket results."
  npm run import:licensed -- --enable --commit
  echo "preview: recomputing chess and cricket."
  npm run recompute -- --category chess
  npm run recompute -- --category cricket
  rm -f "$lock"
  touch "$marker"
  echo "preview: init finished."
else
  echo "preview: database already initialised. Skipping import."
fi

echo "preview: starting the site on port ${PORT:-4317}."
exec npm start
