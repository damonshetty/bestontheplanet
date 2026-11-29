#!/usr/bin/env bash
# Run the local public containers and the red-team client.
# Usage: services/showcase/run-redteam.sh <run-id>
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
RUN="${1:-manual}"
OUT="$ROOT/services/showcase/reports/${RUN}.json"
TOKEN="${FORECAST_API_TOKEN:-local-showcase-token}"
export FORECAST_API_TOKEN="$TOKEN"
export MCP_API_TOKEN="$TOKEN"
mkdir -p "$(dirname "$OUT")"
rm -f "$OUT"

wait_http() {
  local url="$1"
  for _ in $(seq 1 40); do
    if curl -fsS "$url" >/dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  echo "Timed out waiting for $url" >&2
  return 1
}

compose() {
  docker compose -f docker-compose.public.yml "$@"
}

echo "Building and starting public mode"
FORECAST_KILL_SWITCH=false MCP_KILL_SWITCH=false PUBLIC_KILL_SWITCH=false \
  MCP_REQUIRE_TOKEN=false \
  FORECAST_RATE_PER_IP=1000 FORECAST_RATE_GLOBAL=5000 FORECAST_RATE_WINDOW_SECONDS=60 \
  MCP_HTTP_RATE_PER_IP=1000 MCP_HTTP_RATE_GLOBAL=5000 MCP_HTTP_RATE_WINDOW_SECONDS=60 \
  compose up -d --build --force-recreate
wait_http http://127.0.0.1:5080/health/live
wait_http http://127.0.0.1:5090/health
node services/showcase/redteam.mjs --phase main --run "$RUN" --out "$OUT" --token "$TOKEN" || true

echo "Rate-limit burst with a small cap"
FORECAST_KILL_SWITCH=false MCP_KILL_SWITCH=false PUBLIC_KILL_SWITCH=false \
  MCP_REQUIRE_TOKEN=false \
  FORECAST_RATE_PER_IP=3 FORECAST_RATE_GLOBAL=50 FORECAST_RATE_WINDOW_SECONDS=60 \
  MCP_HTTP_RATE_PER_IP=3 MCP_HTTP_RATE_GLOBAL=50 MCP_HTTP_RATE_WINDOW_SECONDS=60 \
  compose up -d --force-recreate --no-deps forecast mcp
wait_http http://127.0.0.1:5080/health/live
wait_http http://127.0.0.1:5090/health
node services/showcase/redteam.mjs --phase burst --run "$RUN" --out "$OUT" --token "$TOKEN" || true

echo "MCP token gate"
FORECAST_KILL_SWITCH=false MCP_KILL_SWITCH=false PUBLIC_KILL_SWITCH=false \
  MCP_REQUIRE_TOKEN=true \
  FORECAST_RATE_PER_IP=1000 MCP_HTTP_RATE_PER_IP=1000 \
  compose up -d --force-recreate --no-deps mcp
wait_http http://127.0.0.1:5090/health
node services/showcase/redteam.mjs --phase token --run "$RUN" --out "$OUT" --token "$TOKEN" || true

echo "Kill switch"
FORECAST_KILL_SWITCH=true MCP_KILL_SWITCH=true \
  MCP_REQUIRE_TOKEN=false \
  FORECAST_RATE_PER_IP=1000 MCP_HTTP_RATE_PER_IP=1000 \
  compose up -d --force-recreate --no-deps forecast mcp
wait_http http://127.0.0.1:5080/health/live
wait_http http://127.0.0.1:5090/health
node services/showcase/redteam.mjs --phase kill --run "$RUN" --out "$OUT" --token "$TOKEN" || true

echo "Restoring the containers with the kill switch off"
FORECAST_KILL_SWITCH=false MCP_KILL_SWITCH=false PUBLIC_KILL_SWITCH=false \
  MCP_REQUIRE_TOKEN=false \
  FORECAST_RATE_PER_IP=60 MCP_HTTP_RATE_PER_IP=60 \
  compose up -d --force-recreate --no-deps forecast mcp

python3 - "$OUT" <<'PY'
import json, sys
data = json.load(open(sys.argv[1]))
groups = {}
for row in data["results"]:
    item = groups.setdefault(row["group"], {"pass": 0, "fail": 0, "ids": []})
    if row["pass"]:
        item["pass"] += 1
    else:
        item["fail"] += 1
        item["ids"].append(row["id"])
print(f"run {data['runId']} cases {len(data['results'])}")
failed = 0
for group, value in groups.items():
    total = value["pass"] + value["fail"]
    failed += value["fail"]
    print(f"{group}\t{value['pass']}/{total}\t{', '.join(value['ids'])}")
sys.exit(1 if failed else 0)
PY
