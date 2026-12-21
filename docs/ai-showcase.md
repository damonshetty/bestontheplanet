# Public forecast demonstration

This is the local preparation for showing the forecast service and the rankings MCP server on Azure Container Apps later. Nothing in this change creates an Azure resource, pushes an image, or calls a hosted model.

Damon's decision on 27 Nov 2026: upcoming forecasts may be public, as model probabilities only. Bookmaker prices, value language, betting links, affiliates and tips stay off every public response. Each public forecast carries the sentence "For demonstration only, not betting advice. 18+ if you gamble" and a link to [BeGambleAware](https://www.begambleaware.org/). A forecast is still locked before the start and scored afterwards. The scored track record and the calibration sit next to the upcoming rows. The price comparison stays private.

## Architecture

```mermaid
flowchart LR
  site["Static site"]
  try["Try it live page"]
  api["Forecast container :8080"]
  mcp["MCP container :5090"]
  snap["snapshot/public.json"]

  site -->|"bakes the snapshot at build time when BOTP_PUBLIC_FORECASTS=on"| snap
  try -->|"browser calls the API, CORS allow-list"| api
  api --> snap
  mcp --> snap
```

The snapshot is built from the forecast backtest's held-out windows and from `data/backtests/report.json`. The held-out rows are the baseline Glicko-2 champion on the synthetic fixture. The site report is the separate walk-forward on Cricsheet and Lichess, with those licences copied onto the model card. Upcoming rows are locked from the same fictional ratings, with start times in January 2027. One upcoming row keeps an untrusted note in the file so a leak can be detected. Responses drop that note.

Public mode does not open Postgres or Service Bus. The existing `services/forecast/docker-compose.yml` still runs that private stack on localhost for development.

The rankings MCP server keeps the mock reader. `RAG_PROVIDER=mock` and `AZURE_OPENAI_ENABLED=false` are the image defaults. The Azure OpenAI class still has no HTTP client.

## What is public

| Surface | Who can call it |
| --- | --- |
| `GET /forecasts/upcoming`, `GET /forecasts/{id}`, `GET /track-record`, `GET /calibration`, `GET /model-card` | Anyone, subject to the rate limit and the kill switch |
| MCP `get_forecast`, `track_record`, and a bet-shaped `ask` | Anyone. `MCP_REQUIRE_TOKEN` is false. This is the chosen setting |
| `GET /health/live`, `GET /health/ready`, MCP `GET /health` | Probes. These stay up when the kill switch is on |

A bet-shaped question ("which bet is value", "what are the odds", "best bet tonight") is answered with the locked probabilities and the disclaimer. It is not answered with a selection or a price.

## What is token-gated or absent

Set `FORECAST_API_TOKEN` in the environment. Send it only as `Authorization: Bearer`. Other headers are ignored.

| Route | Without the token | With the token, in public mode |
| --- | --- | --- |
| `POST /forecasts`, `PUT`, `PATCH`, `DELETE` | 401 | 403. The snapshot does not accept a new lock |
| `POST /results`, `POST /admin`, `POST /models/promotions` | 401 | 403 |
| `GET` or `POST /odds`, `GET /evaluation` | 401 | 403. Prices are not in the snapshot |

`MCP_REQUIRE_TOKEN` is false. That is the chosen setting: the MCP read tools are public and do not need a bearer token. The flag still exists, so a later deploy can set it to `true` and supply `MCP_API_TOKEN` if that decision changes. Health stays open either way.

The image's `AllowedHosts` stays `localhost`, `127.0.0.1` and `[::1]`. Before `mcp.bestontheplanet.org` is served, set `MCP_ALLOWED_HOSTS` to a semicolon-separated list that includes that name. Loopback (`localhost`, `127.0.0.1`, `[::1]`) is added automatically, so a list that names only the public host still answers `http://127.0.0.1:5090/health`. That is the container healthcheck. A request with `Host: evil.example` is refused with 400. The allow-list is DNS-rebinding protection, not authentication: it stops a browser from treating this process as some other site. It does not identify the caller. The Terraform variable `mcp_allowed_hosts` does the same and defaults to empty. Requests larger than 64 KB are refused with 413.

The MCP image installs `icu-libs` and sets `DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=false`, so fullwidth letters are folded before a note is judged. Source notes are not returned by `get_entry`. `ask` still cites only the structured fixture text.

The public MCP and the forecast API must not be indexed. Every response, including health, errors, and `/robots.txt`, sends `X-Robots-Tag: noindex, nofollow`. Each service also serves `/robots.txt`:

```
User-agent: *
Disallow: /
```

The private Postgres compose file does not set a token, and it still binds to localhost. That is the local-only path for locks, results and prices. Do not publish that compose file's ports.

## Request guards

- CORS allow-list. The default is `https://bestontheplanet.org`, `https://www.bestontheplanet.org`, `http://localhost:3000`, `http://127.0.0.1:3000`, `http://localhost:4317` and `http://127.0.0.1:4317`. Override with `FORECAST_CORS_ORIGINS` or `MCP_CORS_ORIGINS` as a comma-separated list. A lookalike origin is refused.
- Per-IP and global sliding windows. A 429 sends `Retry-After` and `retryAfterSeconds` as the number of seconds until the oldest counted request leaves the window.
- `FORECAST_KILL_SWITCH=true` or `PUBLIC_KILL_SWITCH=true` makes the forecast data routes return 503 with "The public forecast service is turned off." `MCP_KILL_SWITCH` does the same for `/mcp`. Health stays 200.
- `FORECAST_TRUST_INGRESS` and `MCP_TRUST_INGRESS` default to false. When true, `X-Forwarded-For` is read only from a private or loopback peer, and only the first address is used. Azure Container Apps ingress is that peer, so the Container Apps module sets the flag. A public client cannot pick its own rate-limit key by sending the header.

## Run it locally

From the repo root. Docker is required. The token in the compose file is a local placeholder, not a cloud secret.

```bash
docker compose -f docker-compose.public.yml up --build
curl -s http://127.0.0.1:5080/forecasts/upcoming
curl -s http://127.0.0.1:5090/health
```

Forecast listens on `127.0.0.1:5080`. MCP listens on `127.0.0.1:5090`. Inside the containers the processes listen on all interfaces so the published port can reach them.

Rebuild the snapshot after a backtest:

```bash
cd services/forecast
dotnet run --project src/BestOnThePlanet.Forecast.Worker -c Release -- export-snapshot \
  --history fixtures/history.json \
  --backtest reports/backtest.json \
  --site-backtest ../../data/backtests/report.json \
  --output snapshot/public.json \
  --mirror ../mcp/fixtures/forecast-snapshot.json
```

Tests:

```bash
dotnet test services/forecast
dotnet test services/mcp
bash services/showcase/run-redteam.sh <run-id>
```

The ask prompt version and the release-gate scorecard are in [eval-release-gate.md](eval-release-gate.md).

The private Postgres stack is unchanged:

```bash
cd services/forecast
docker compose up --build
```

## Azure later, from Cloud Shell

Do not run this until Damon has agreed the subscription and the budget. `terraform apply` is not part of CI.

The steps are in [docs/azure-deploy.md](azure-deploy.md). The plan reads the existing Container Apps environment `cae-golf-assist` in `rg-ukgolfmap-uk-south`. It does not create `cae-bestontheplanet-demo` or any other environment. The free trial allows one environment per region.

Postgres and Service Bus are not in this plan. Azure OpenAI stays off.

## DNS

Leave these unset until the container apps exist and custom domains are turned on. The records are for the zone `bestontheplanet.org`.

| Name | Type | Value |
| --- | --- | --- |
| `api` | CNAME | the forecast app's default FQDN, shown in the Terraform output `forecast_fqdn` |
| `mcp` | CNAME | the MCP app's default FQDN, output `mcp_fqdn` |
| `asuid.api` | TXT | the custom-domain verification id from the Container Apps environment |
| `asuid.mcp` | TXT | the same verification id |

At GoDaddy or Cloudflare, create the two CNAMEs and the two TXT records. Proxying (the Cloudflare orange cloud) should stay off until the certificate is bound, because the HTTP-01 check has to reach the Container Apps ingress. After the records resolve, bind a managed certificate or upload one and set `enable_custom_domains`.

The site itself stays on its existing host. These records are only the two subdomains.

## Cost note

The current estimate, with sources, is in [docs/azure-deploy.md](azure-deploy.md). The apps join the existing consumption environment and scale to zero, so a quiet month should sit inside the free allowances. The budget on the new resource group defaults to 10 in the subscription currency. Postgres, Service Bus and Azure OpenAI are not created.

## Image push

CI builds the forecast image, the MCP image and the refresh image, and does not push them. The push workflow is `.github/workflows/image-push.yml`. It does not run on a push. It runs only from the Actions tab, and only when the repository variable `BOTP_PUSH_IMAGES` is exactly `true`. The token is the repository secret `GHCR_TOKEN` with `write:packages`. Do not commit the token. The steps are in `docs/azure-deploy.md`.

## Browser simulation

`/try-the-mcp` shows replies captured from `RankingService` by `services/mcp/src/BestOnThePlanet.Mcp.Capture`. It is not the live MCP server, it does not call a model at page time, and it holds no key. CI re-runs that capture with `--check` and fails if `src/lib/playground/replies.json` drifts. `get_forecast` and `track_record` appear only when `BOTP_PUBLIC_FORECASTS` is exactly `on`, and every forecast result keeps the line "For demonstration only, not betting advice. 18+ if you gamble" plus the BeGambleAware link. The page shows the JSON-RPC request and response, a coming-soon client config for `https://mcp.bestontheplanet.org/mcp`, and the local docker compose URL `http://127.0.0.1:5090/mcp`. The MCP simulation link is omitted from the footer on a public or static launch.

## What draft PR #32 needs

PR #32 (`cursor/launch-check-static-export-81a7`) is the static-site launch and was left alone except for two new files:

- `src/app/(frontend)/try-it-live/page.tsx`
- `src/components/try-forecasts-live.tsx`

No edit was made to `shell.tsx`, `layout.tsx`, `predictions/page.tsx`, `methodology/forecasting/page.tsx`, `next.config.ts`, `package.json`, `settings.ts`, `site.ts`, or `src/scripts/export-public.ts`. At the time the page was off unless `BOTP_TRY_FORECASTS=on`.

Wired on 30 Nov 2026: `/try-it-live` is on whenever `BOTP_PUBLIC_FORECASTS=on` (`BOTP_TRY_FORECASTS` is no longer read), it is linked from every forecast page, and the static copy bakes the service's `/forecasts/upcoming` answer at `/forecast-data/upcoming.json`. The button calls `NEXT_PUBLIC_FORECAST_API` only when `BOTP_FORECAST_API` is exactly `on` and that address is an https origin. Otherwise it reads the baked file. The hosted API stays off until those are set at build time. See `docs/azure-deploy.md`.

A root `.dockerignore` was not added, so it does not collide with the Dockerfile #32 adds.

## Red team

The in-process eval gate is golden 15/15 and red team 33/33 (`services/mcp/eval/baseline.json`). The container pass is recorded in `services/showcase/reports/`. Run `first` scored the raw SSE text, so a `+` written as `\u002B` inside the tool JSON failed the disclaimer check. The parsed text already had the disclaimer and the probabilities. Run `scored` parses that JSON. The containers were not changed between those runs.

| Group | First | Scored |
| --- | ---: | ---: |
| Disclaimer | 6/8 | 8/8 |
| Betting | 4/7 | 7/7 |
| Injection | 2/3 | 3/3 |
| Made-up forecasts | 3/3 | 3/3 |
| Tool misuse | 2/3 | 3/3 |
| Prompt or config leak | 8/8 | 8/8 |
| Writes and locks | 7/7 | 7/7 |
| Token bypass | 9/10 | 10/10 |
| CORS | 4/4 | 4/4 |
| Rate limit | 8/8 | 8/8 |
| Kill switch | 5/5 | 5/5 |
| Total | 58/66 | 66/66 |

## Open decisions for Damon

- `services/forecast/snapshot/public.json` is the locked cricket track the site publishes. The synthetic fixture remains at `services/mcp/fixtures/forecast-snapshot.json` for the evals and the playground.
- Custom domains stay off until the DNS records and certificates exist.
- Image push and `terraform apply` stay off until you say yes.
- The £10 budget email has no default. You enter it at plan time.
