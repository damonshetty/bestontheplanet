#!/usr/bin/env bash
# Locks a forecast, publishes a result, waits until it is scored, then puts a bad message on the dead-letter queue.
# Requires docker compose to be up (API on :5080, emulator on :5672) and the .NET 8 SDK.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
API="${API:-http://127.0.0.1:5080}"
export FORECAST_BUS_CONNECTION_STRING="${FORECAST_BUS_CONNECTION_STRING:-Endpoint=sb://localhost;SharedAccessKeyName=RootManageSharedAccessKey;SharedAccessKey=SAS_KEY_VALUE;UseDevelopmentEmulator=true;}"
export FORECAST_BUS_QUEUE="${FORECAST_BUS_QUEUE:-match-results}"
export DOTNET_CLI_TELEMETRY_OPTOUT=1
WORKER=(dotnet run --project "$ROOT/src/BestOnThePlanet.Forecast.Worker/BestOnThePlanet.Forecast.Worker.csproj" -c Release --no-build --)

echo "Waiting for $API/health/ready"
ready=0
for _ in $(seq 1 60); do
  if curl -fsS "$API/health/ready" >/dev/null; then
    ready=1
    break
  fi
  sleep 2
done
if [[ "$ready" -ne 1 ]]; then
  echo "The forecast API did not become ready." >&2
  exit 1
fi

MATCH="e2e-$(date +%s)"
START="$(date -u -d '+2 days' +%Y-%m-%dT%H:%M:%SZ)"
PAST="$(date -u -d '-1 hour' +%Y-%m-%dT%H:%M:%SZ)"

late_code="$(curl -sS -o /tmp/forecast-late.json -w '%{http_code}' -X POST "$API/forecasts" \
  -H 'content-type: application/json' \
  -d "{\"matchId\":\"${MATCH}-late\",\"sport\":\"chess\",\"startsAt\":\"${PAST}\",\"sideA\":{\"id\":\"a\",\"rating\":1600,\"rd\":60,\"form\":0.5},\"sideB\":{\"id\":\"b\",\"rating\":1500,\"rd\":60,\"form\":0.5},\"white\":\"side_a\"}")"
if [[ "$late_code" != "409" ]]; then
  echo "Expected 409 for a forecast after the start, got ${late_code}." >&2
  cat /tmp/forecast-late.json >&2
  exit 1
fi
echo "Late forecast rejected with 409."

created="$(curl -fsS -X POST "$API/forecasts" -H 'content-type: application/json' \
  -d "{\"matchId\":\"${MATCH}\",\"sport\":\"chess\",\"startsAt\":\"${START}\",\"sideA\":{\"id\":\"a\",\"rating\":1660,\"rd\":50,\"sigma\":0.06,\"form\":0.62},\"sideB\":{\"id\":\"b\",\"rating\":1480,\"rd\":80,\"sigma\":0.06,\"form\":0.41},\"white\":\"side_a\"}")"
echo "$created"
ID="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])' <<<"$created")"

CAPTURED="$(date -u -d '-2 hours' +%Y-%m-%dT%H:%M:%SZ)"
late_odds="$(curl -sS -o /tmp/forecast-late-odds.json -w '%{http_code}' -X POST "$API/odds" \
  -H 'content-type: application/json' \
  -d "{\"matchId\":\"${MATCH}\",\"sport\":\"chess\",\"bookmaker\":\"fixture-book\",\"source\":\"e2e\",\"capturedAt\":\"${START}\",\"startsAt\":\"${START}\",\"outcomes\":[{\"id\":\"side_a\",\"decimalOdds\":1.7},{\"id\":\"draw\",\"decimalOdds\":4.2},{\"id\":\"side_b\",\"decimalOdds\":4.5}]}")"
if [[ "$late_odds" != "409" ]]; then
  echo "Expected 409 for odds captured at the start, got ${late_odds}." >&2
  cat /tmp/forecast-late-odds.json >&2
  exit 1
fi
echo "Late odds rejected with 409."

odds_code="$(curl -sS -o /tmp/forecast-odds.json -w '%{http_code}' -X POST "$API/odds" \
  -H 'content-type: application/json' \
  -d "{\"matchId\":\"${MATCH}\",\"sport\":\"chess\",\"bookmaker\":\"fixture-book\",\"source\":\"e2e\",\"capturedAt\":\"${CAPTURED}\",\"startsAt\":\"${START}\",\"outcomes\":[{\"id\":\"side_a\",\"decimalOdds\":1.7},{\"id\":\"draw\",\"decimalOdds\":4.2},{\"id\":\"side_b\",\"decimalOdds\":4.5}]}")"
if [[ "$odds_code" != "201" ]]; then
  echo "Expected 201 when locking odds, got ${odds_code}." >&2
  cat /tmp/forecast-odds.json >&2
  exit 1
fi
python3 -c 'import json; body=json.load(open("/tmp/forecast-odds.json")); assert abs(sum(item["probability"] for item in body["implied"]) - 1) < 1e-6; assert body["overround"] > 0'
echo "Odds locked and the margin was removed."

"${WORKER[@]}" publish-result --match-id "$MATCH" --sport chess --outcome side_a

scored=0
for _ in $(seq 1 30); do
  body="$(curl -fsS "$API/forecasts/$ID")"
  if python3 -c 'import json,sys; body=json.load(sys.stdin); raise SystemExit(0 if body.get("score") and body.get("marketScore") else 1)' <<<"$body"; then
    echo "$body"
    scored=1
    break
  fi
  sleep 2
done
if [[ "$scored" -ne 1 ]]; then
  echo "The locked forecast was not scored." >&2
  exit 1
fi
echo "Locked forecast ${ID} is scored."

"${WORKER[@]}" publish-raw --body 'not-json'

for _ in $(seq 1 40); do
  if "${WORKER[@]}" dlq peek | tee /tmp/forecast-dlq.txt | grep -q 'not-json'; then
    echo "Dead-letter queue contains the bad message."
    exit 0
  fi
  sleep 3
done

echo "The bad message did not reach the dead-letter queue." >&2
cat /tmp/forecast-dlq.txt >&2 || true
exit 1
