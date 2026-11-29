#!/usr/bin/env bash
# The image healthcheck is wget http://127.0.0.1:5090/health.
# That must stay 200 when MCP_ALLOWED_HOSTS names only the public host.
# Host: evil.example must be 400. The allow-list is DNS-rebinding protection, not authentication.
set -euo pipefail
IMAGE="${1:-botp-mcp:local}"
NAME="mcp-health-host-$$"
if docker info >/dev/null 2>&1; then
  DOCKER=(docker)
else
  DOCKER=(sudo docker)
fi
"${DOCKER[@]}" rm -f "$NAME" >/dev/null 2>&1 || true
"${DOCKER[@]}" run -d --name "$NAME" \
  -e MCP_ALLOWED_HOSTS=mcp.bestontheplanet.org \
  -e MCP_HTTP_BIND=0.0.0.0 \
  -e MCP_HTTP_PORT=5090 \
  -e RAG_PROVIDER=mock \
  -e AZURE_OPENAI_ENABLED=false \
  -e DOTNET_CLI_TELEMETRY_OPTOUT=1 \
  "$IMAGE" >/dev/null
cleanup() { "${DOCKER[@]}" rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT
for _ in $(seq 1 30); do
  if "${DOCKER[@]}" exec "$NAME" wget -qO- http://127.0.0.1:5090/health >/tmp/mcp-health-body; then
    break
  fi
  sleep 1
done
grep -q '"status":"ok"' /tmp/mcp-health-body
evil="$("${DOCKER[@]}" exec "$NAME" wget -S -O /dev/null --header='Host: evil.example' http://127.0.0.1:5090/health 2>&1 || true)"
printf '%s\n' "$evil" | grep -q ' 400 '
echo "container-health-host-ok"
