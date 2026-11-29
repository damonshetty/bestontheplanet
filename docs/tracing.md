# A local timeline for one question

This is for Damon, on his own computer. It shows the steps one question took through the MCP `ask` tool. It does not call Azure, and it does not need an account. If you never turn it on, the MCP server and the forecast service behave as they do today.

The viewer is the standalone .NET Aspire dashboard, in Docker, at `http://127.0.0.1:18888`. Port 4317 is left for the website.

## Turn it on

```bash
docker compose --profile otel -f otel/docker-compose.yml up
```

In another window:

```bash
export OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:18890
export OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
```

Then start the two services. From the Aspire AppHost, which also passes the forecast address so one trace can cross both programs:

```bash
dotnet run --project services/observability/BestOnThePlanet.AppHost
```

Or keep using the public compose file, which does not set the collector address:

```bash
docker compose -f docker-compose.public.yml up --build
```

That file is unchanged in spirit: no collector, telemetry stays off. To send a timeline from those containers, point them at the host:

```bash
export OTEL_EXPORTER_OTLP_ENDPOINT=http://host.docker.internal:18890
export OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
export FORECAST_API_URL=http://forecast:8080
```

Ask the MCP server to use the `ask` tool. Open `http://127.0.0.1:18888`, then Traces. One row should contain `mcp.tool.ask`, then `ask`, then `ask.guard`, `ask.retrieval`, `ask.provider`, `ask.faithfulness`, and either `ask.refusal` or `ask.assemble`. A `get_forecast` call that reaches the forecast service hangs `forecast.request` under the same trace. The link is the W3C `traceparent` header. It does not contain the question.

Metrics are the counts: `ask.latency`, `ask.requests`, `ask.refusals`, `ask.tokens`, and `ask.estimated_cost_usd`. The cost description starts with NOT A BILL. This path is MOCK and the amount is zero, because the mock reader does not call a model.

Stop the viewer:

```bash
docker compose --profile otel -f otel/docker-compose.yml down
```

To force the send off even if an address is set:

```bash
export OTEL_SDK_DISABLED=true
```

or

```bash
export BOTP_OTEL=false
```

## What is not recorded

The question is not a step label. A name, an email, and the text of the question are not step labels. Each ask step can carry the length of the tidied question and a SHA-256 of that tidied text. The hash is salted with a random value created when the process starts. That salt is not written on the span, so someone who can see the trace cannot test a guessed question against the hash. The fingerprint is not a metric label, so every distinct question does not become its own series.

A public collector address is ignored. An Azure address is ignored. A URL with a username or password is ignored. A private address such as 10.1.2.3, 192.168.1.1 or 172.16.0.1 is not treated as local. A single-word hostname such as `collector` is not treated as local, because a DNS search suffix can send it off the machine. The HTTP spans drop `user_agent.original`. List a compose name in `BOTP_OTLP_ALLOWED_HOSTS` if you need it. If the dashboard is not running, the tool still returns its answer. The send fails and is thrown away.

Azure Monitor is referenced in `ServiceDefaults` and stays off. Nothing here sets `BOTP_OTEL_EXPORTER=azure`, and no connection string is committed. There is no Azure Monitor account. Setting `BOTP_OTEL_EXPORTER=azure` with a real connection string sends telemetry to Azure and bypasses the local-only gate: `AddBotpTelemetry` returns before that check runs.

## Checks

```bash
dotnet test services/mcp/tests/BestOnThePlanet.Mcp.Tests/BestOnThePlanet.Mcp.Tests.csproj -c Release
dotnet build services/observability/BestOnThePlanet.AppHost/BestOnThePlanet.AppHost.csproj -c Release
```

The tests look for the step names, for the hash and the length, for the MOCK label, and for the question text being absent. They also check that export stays off when the address is unset, when it points at Azure, when it contains a password, and when `OTEL_SDK_DISABLED=true`.
