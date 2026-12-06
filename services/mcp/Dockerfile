# Production image for the local public demo. The process listens on 0.0.0.0 inside the
# container. Compose publishes that port on 127.0.0.1 only. The Azure OpenAI switch stays off.
# Build context is services/ so the shared telemetry project is visible.
FROM mcr.microsoft.com/dotnet/sdk:8.0-alpine AS build
WORKDIR /src
COPY mcp/Directory.Build.props mcp/global.json mcp/
COPY mcp/src/ mcp/src/
COPY mcp/fixtures/ mcp/fixtures/
COPY mcp/prompts/ mcp/prompts/
COPY forecast/snapshot/public.json forecast/snapshot/public.json
COPY observability/BestOnThePlanet.Telemetry/ observability/BestOnThePlanet.Telemetry/
COPY observability/BestOnThePlanet.ServiceDefaults/ observability/BestOnThePlanet.ServiceDefaults/
RUN dotnet publish mcp/src/BestOnThePlanet.Mcp.Server/BestOnThePlanet.Mcp.Server.csproj -c Release -o /app /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:8.0-alpine
# ICU is required. Without it the runtime uses invariant globalisation and
# string.Normalize(FormKC) leaves fullwidth letters unchanged.
RUN apk add --no-cache wget icu-libs
WORKDIR /app
COPY --from=build --chown=app:app /app ./
# The published locked track. Local compose and the evals keep the synthetic fixture below.
# Azure sets FORECAST_SNAPSHOT_PATH to this file.
COPY --from=build --chown=app:app /src/forecast/snapshot/public.json /app/snapshot/public.json
USER app
ENV RAG_PROVIDER=mock \
    AZURE_OPENAI_ENABLED=false \
    MCP_HTTP_BIND=0.0.0.0 \
    MCP_HTTP_PORT=5090 \
    FORECAST_SNAPSHOT_PATH=/app/fixtures/forecast-snapshot.json \
    DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=false \
    DOTNET_CLI_TELEMETRY_OPTOUT=1
EXPOSE 5090
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 \
    CMD wget -qO- http://127.0.0.1:5090/health || exit 1
ENTRYPOINT ["dotnet", "BestOnThePlanet.Mcp.Server.dll", "--http"]
