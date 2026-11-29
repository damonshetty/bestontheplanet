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

  site -->|"bakes the snapshot at build time when BOTP_TRY_FORECASTS=on"| snap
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

The private Postgres stack is unchanged:

```bash
cd services/forecast
docker compose up --build
```

## Azure later, from Cloud Shell

Do not run this until Damon has agreed the subscription and the £10 budget. `terraform apply` is not part of this change, and CI does not apply it.

```bash
git clone https://github.com/damonshetty/bestontheplanet.git
cd bestontheplanet
git checkout <this-branch>
cd infra/azure
terraform init
terraform plan \
  -var="ghcr_username=YOUR_GITHUB_USER" \
  -var="ghcr_token=YOUR_READ_PACKAGES_TOKEN" \
  -var="forecast_api_token=A_LONG_RANDOM_TOKEN" \
  -var="mcp_api_token=A_SECOND_LONG_RANDOM_TOKEN" \
  -var="budget_email=you@example.com"
```

Prefer omitting `-var` for the secrets and letting Terraform prompt, so the values are not stored in shell history. `terraform.tfvars` is gitignored.

When the plan looks right:

```bash
terraform apply
```

The module creates a resource group `rg-bestontheplanet-uk-south` in `uksouth`, a Log Analytics workspace with a 1 GB daily cap and 30-day retention, a Container Apps environment, and two container apps. Each app scales from 0 to 1 replica and has external ingress. The registry password and the bearer tokens are Container Apps secrets. Custom domains are off unless `-var="enable_custom_domains=true"` and both certificate ids are set.

Postgres and Service Bus are not in this module. Comments in `infra/azure/main.tf` say where they would go for the private mode.

`terraform plan` against Azure needs a logged-in Azure account. This repository run did not have one, so plan was not executed against a subscription. `terraform fmt` and `terraform validate` were run here. Validate checks the configuration. It does not contact Azure. Plan needs credentials because the Azure provider logs in before it can build a plan.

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

These are estimates, not a quote. Prices move, and a stopped revision can still incur a small environment charge.

| Piece | Estimate |
| --- | --- |
| Container Apps environment, consumption, scale to zero, two apps idle | about £0 to £3 in a quiet month |
| A few hours of 0.25 vCPU and 0.5 GiB while someone clicks through the demo | well under £1 |
| Log Analytics, 1 GB daily cap, 30-day retention, light probe traffic | about £0 to £2 |
| Budget alert | no charge for the alert itself |
| Postgres and Service Bus | not created, so £0 in v1 |
| Azure OpenAI | not called, so £0 |

The budget alert is £10 per month on the resource group, at 80% and at 100%, to `budget_email`. The cap is there so a forgotten replica or a log spike is noticed before it costs more than a meal. It is an estimate that the resources above should sit inside that £10, not a promise from Azure.

## Image push

CI builds both images and does not push them. The `showcase-push` job is `if: false`. To turn it on later, see the comment in `.github/workflows/ci.yml`: a branch condition, a repository variable, a `GHCR_TOKEN` secret with `write:packages`, and the login steps. Do not commit the token.

## Browser simulation

`/try-the-mcp` shows replies captured from `RankingService` by `services/mcp/src/BestOnThePlanet.Mcp.Capture`. It is not the live MCP server, it does not call a model at page time, and it holds no key. CI re-runs that capture with `--check` and fails if `src/lib/playground/replies.json` drifts. `get_forecast` and `track_record` appear only when `BOTP_PUBLIC_FORECASTS` is exactly `on`, and every forecast result keeps the line "For demonstration only, not betting advice. 18+ if you gamble" plus the BeGambleAware link. The page shows the JSON-RPC request and response, a coming-soon client config for `https://mcp.bestontheplanet.org/mcp`, and the local docker compose URL `http://127.0.0.1:5090/mcp`. The MCP simulation link is omitted from the footer on a public or static launch.

## What draft PR #32 needs

PR #32 (`cursor/launch-check-static-export-81a7`) is the static-site launch and was left alone except for two new files:

- `src/app/(frontend)/try-it-live/page.tsx`
- `src/components/try-forecasts-live.tsx`

No edit was made to `shell.tsx`, `layout.tsx`, `predictions/page.tsx`, `methodology/forecasting/page.tsx`, `next.config.ts`, `package.json`, `settings.ts`, `site.ts`, or `src/scripts/export-public.ts`. The page is off unless `BOTP_TRY_FORECASTS=on`. While it is off, the route renders the disclaimer and a sentence that the demo is switched off. It does not fetch the API and it does not read the snapshot.

When #32 wires the launch, it should:

1. Add a nav link to `/try-it-live` in `src/components/shell.tsx` if the page should be visible.
2. Set `BOTP_TRY_FORECASTS=on` for the build that should bake the snapshot. The page reads `services/forecast/snapshot/public.json` and drops the untrusted note.
3. Set `NEXT_PUBLIC_FORECAST_API` to the public forecast origin, for example `https://api.bestontheplanet.org`, so the button calls the live API.
4. Keep the site origin on the CORS allow-list. The defaults already include the apex and `www`.
5. Leave bookmaker prices out of the static export. The snapshot file has none in the fields the page renders.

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

- The snapshot's scored rows are the synthetic fixture's held-out windows, plus the published site backtest summary. They are not a live feed of named players. Replacing them with a fresh export is a later edit to the snapshot, not a new service.
- Custom domains stay off until the DNS records and certificates exist.
- Image push and `terraform apply` stay off until you say yes.
- The £10 budget email has no default. You enter it at plan time.
