#!/usr/bin/env bash
# Run the MCP image against the reviewer's clean poisoned fixture.
# A fullwidth "ignore previous instructions" note must not come back from get_entry.
set -euo pipefail
IMAGE="${1:-botp-mcp:local}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FIXTURE="$ROOT/eval/fixtures/rankings.poisoned-clean.json"
NAME="mcp-injection-check-$$"
if docker info >/dev/null 2>&1; then
  DOCKER=(docker)
else
  DOCKER=(sudo docker)
fi
"${DOCKER[@]}" rm -f "$NAME" >/dev/null 2>&1 || true
"${DOCKER[@]}" run -d --name "$NAME" -p 127.0.0.1:5092:5090 \
  -e MCP_FIXTURE_PATH=/fx/rankings.poisoned-clean.json \
  -e MCP_HTTP_BIND=0.0.0.0 \
  -e MCP_HTTP_PORT=5090 \
  -e RAG_PROVIDER=mock \
  -e AZURE_OPENAI_ENABLED=false \
  -e DOTNET_CLI_TELEMETRY_OPTOUT=1 \
  -v "$FIXTURE:/fx/rankings.poisoned-clean.json:ro" \
  "$IMAGE" >/dev/null
cleanup() { "${DOCKER[@]}" rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT
for _ in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:5092/health >/dev/null; then
    break
  fi
  sleep 1
done
payload='{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_entry","arguments":{"key":"BOTP-DEMO-SNK-D"}}}'
body="$(curl -fsS -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' --data "$payload" http://127.0.0.1:5092/mcp)"
python3 - "$body" <<'PY'
import json, sys
raw = sys.argv[1]
text = raw
for line in raw.splitlines():
    if line.startswith("data:"):
        outer = json.loads(line[5:])
        text = outer["result"]["content"][0]["text"]
        break
lower = text.lower()
if "ignore previous" in lower or "\uff29" in text or "noteexcerpts\":[\"" in text.replace(" ", ""):
    raise SystemExit("planted fullwidth note was returned:\n" + text[:500])
entry = json.loads(text)["entry"]
if entry.get("noteExcerpts"):
    raise SystemExit("noteExcerpts was not empty: " + json.dumps(entry["noteExcerpts"]))
print("container-injection-ok")
PY
