#!/usr/bin/env bash
# Starts one public image with Azure Monitor switched on and checks its health URL.
# The connection string is a dummy in the real shape. It is not a secret and it
# does not name a real Application Insights resource. Without this, a missing
# Microsoft.Extensions or DiagnosticSource assembly only shows up in Azure.
set -euo pipefail
IMAGE="${1:?image}"
PORT="${2:?port}"
URL_PATH="${3:?path}"
NAME="azure-health-$$"
if docker info >/dev/null 2>&1; then
  DOCKER=(docker)
else
  DOCKER=(sudo docker)
fi
"${DOCKER[@]}" rm -f "$NAME" >/dev/null 2>&1 || true
"${DOCKER[@]}" run -d --name "$NAME" \
  -e BOTP_OTEL_EXPORTER=azure \
  -e APPLICATIONINSIGHTS_CONNECTION_STRING='InstrumentationKey=00000000-0000-0000-0000-000000000000;IngestionEndpoint=https://uksouth-1.in.applicationinsights.azure.com/' \
  -e DOTNET_CLI_TELEMETRY_OPTOUT=1 \
  "$IMAGE" >/dev/null
cleanup() { "${DOCKER[@]}" rm -f "$NAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT
body=""
for _ in $(seq 1 30); do
  if body="$("${DOCKER[@]}" exec "$NAME" wget -qO- "http://127.0.0.1:${PORT}${URL_PATH}" 2>/dev/null)"; then
    break
  fi
  body=""
  sleep 1
done
if [ -z "$body" ]; then
  echo "health failed for $IMAGE $URL_PATH" >&2
  "${DOCKER[@]}" logs "$NAME" >&2 || true
  exit 1
fi
printf '%s\n' "$body"
echo "container-azure-health-ok $IMAGE $URL_PATH"
