# Forecast service

A .NET 8 forecast service for chess and cricket. Private mode locks a forecast in Postgres and scores it when a result arrives on Service Bus. Public mode serves a read-only snapshot of model probabilities for a later demonstration on Azure Container Apps. It does not need Postgres at runtime. The public copy, the token gate, and the Azure plan are described in `docs/ai-showcase.md`.

The Next.js site calls this service only when `BOTP_FORECAST_API` is exactly `on` and `NEXT_PUBLIC_FORECAST_API` is an https origin. Both stay unset, so the site keeps the baked snapshot. The Terraform under `services/forecast/infra/terraform` is the earlier private sketch. The plan that matches the public demonstration is `infra/azure`. It reads the existing environment `cae-golf-assist` and has not been applied. The steps are in `docs/azure-deploy.md`.

## What it does

Chess forecasts are win, draw and loss. Cricket forecasts are win and loss. Both use the same pre-match features: Glicko-2 rating, rating deviation, a form rate in `[0, 1]`, and either piece colour (chess) or home advantage (cricket).

Two models score every locked match:

- **baseline-glicko2** is the champion at startup. Its only signal is the symmetric Glicko-2 expected score. The update itself is a port of `src/lib/scoring/glicko.ts` and matches Mark Glickman's worked example. Chess turns that score into three outcomes with a fixed draw mass of 0.32 that shrinks as the rating gap grows. The draw mass is not fitted. Form, colour and home are ignored, on purpose.
- **mlnet-sdca** is the challenger. It is an ML.NET maximum-entropy classifier trained in-process on the synthetic fixture. It sees the rating gap, both deviations, form, home or colour, and the baseline expected score.

A challenger is promoted only when, on the **same locked forecasts**, its Brier score and its log loss both beat the champion by at least a configured margin, and the sample is at least the configured minimum. The defaults are a Brier margin of 0.005, a log-loss margin of 0.01 (the same log-loss bar the site's retune uses) and 30 matches. Every decision is stored, including a refusal. Lower is better for both scores.

Brier and log loss match `src/lib/predictions/metrics.ts`. Brier is the multiclass sum of squared errors. Log loss is the natural log of the probability on the outcome that happened, floored at `1e-15`. A tie for the favourite is not counted as a correct pick. Calibration bins are on the favourite's probability.

Rolling means and the population stability index are in `Drift.cs` and match `src/lib/monitoring/metrics.ts`. PSI below 0.10 is no significant shift. From 0.10 up to 0.25 is moderate. 0.25 or above is a large shift. Cricket alerts only when both windows have at least 30 rows. Chess alerts only when the recent window has at least 200 rows; fewer is insufficient data and does not alert. Numeric bins are deciles of the reference sample, applied unchanged to the recent sample. An empty bin is kept. A bin share below 0.0001 is raised to 0.0001 before the logarithm. A complete rolling Brier alerts when it is more than 0.05 above the published baseline. The public file is written by the site job from real forecasts. This service does not publish the synthetic fixture as that file.

## Architecture

```mermaid
flowchart LR
  caller["Local caller"]
  api["Forecast API :5080"]
  worker["Worker :5081"]
  pg[("Postgres schema forecast_svc")]
  site[("Site Postgres, optional read only")]
  bus["Service Bus emulator queue match-results"]
  dlq["Dead-letter sub-queue"]

  caller -->|"POST /forecasts before the start"| api
  api --> pg
  site -.->|"ratings only, if RATINGS_DATABASE_URL is set"| api
  bus --> worker
  worker -->|"score each model once"| pg
  worker -->|"abandon until max delivery"| dlq
  worker -->|"dlq replay"| bus
```

| Project | Role |
| --- | --- |
| `src/BestOnThePlanet.Forecast.Core` | Glicko-2, baseline, locking, Brier and log loss, promotion rule, backtest split. No Azure and no database types. |
| `src/BestOnThePlanet.Forecast.Infrastructure` | EF Core schema `forecast_svc`, ML.NET trainer, JSON and CSV history, optional read-only Payload query, OpenTelemetry. |
| `src/BestOnThePlanet.Forecast.Api` | Minimal API. |
| `src/BestOnThePlanet.Forecast.Worker` | Service Bus consumer, dead-letter commands, fixture generator, backtest command. |
| `tests/BestOnThePlanet.Forecast.Tests` | xUnit. The suite uses synthetic rows and an in-memory store. It does not need Postgres, Docker or a real dump. |

## Run it locally

You need the .NET 8 SDK and Docker. From this directory:

```bash
docker compose up --build
```

Compose starts:

- Postgres 16 on host port **5433**, database `forecast`, user `forecast`, password `forecast`. Port 5433 leaves the site's Postgres on 5432 alone.
- Azure SQL Edge and the Azure Service Bus emulator. The emulator password `ForecastLocal1!` is a local-only SQL password, the same kind of value as the site's compose file. It is not a cloud key. The well-known emulator shared access key is the literal `SAS_KEY_VALUE` from Microsoft's emulator docs.
- The API on `http://127.0.0.1:5080`.
- The worker on `http://127.0.0.1:5081`.

The API migrates `forecast_svc` on startup and seeds a champion and a challenger per sport. The first boot trains the ML.NET model from `fixtures/history.json` into the `forecast-models` volume. A Postgres advisory lock stops the API and the worker seeding two champions.

SQL Edge and the emulator take a minute. `GET /health/ready` is 200 when Postgres answers.

```bash
curl -s http://127.0.0.1:5080/health/live
curl -s http://127.0.0.1:5080/models

curl -s -X POST http://127.0.0.1:5080/forecasts \
  -H 'content-type: application/json' \
  -d '{
    "matchId": "demo-chess-1",
    "sport": "chess",
    "startsAt": "2026-12-01T15:00:00Z",
    "sideA": { "id": "white", "rating": 1660, "rd": 50, "sigma": 0.06, "form": 0.62 },
    "sideB": { "id": "black", "rating": 1480, "rd": 80, "sigma": 0.06, "form": 0.41 },
    "white": "side_a"
  }'
```

A cricket body uses `"home": "side_a"` and no colour. A second POST for the same match returns the original probabilities and `"alreadyLocked": true`. A start time that is already past returns **409**. `PUT`, `PATCH` and `DELETE` on a forecast return **405**.

Ids can be used instead of ratings. `fixtures/ratings.json` is a fictional lookup. If `RATINGS_DATABASE_URL` is set, the service first tries a single `SELECT` against the site's `ranking_snapshots` table, with `default_transaction_read_only=on` on the connection. Form is not on that snapshot, so a looked-up side gets form 0.5. The site database is never written.

### Score a result

Publish onto the emulator, then read the forecast again. The worker has to be running.

```bash
export FORECAST_BUS_CONNECTION_STRING='Endpoint=sb://localhost;SharedAccessKeyName=RootManageSharedAccessKey;SharedAccessKey=SAS_KEY_VALUE;UseDevelopmentEmulator=true;'
export FORECAST_BUS_QUEUE=match-results

dotnet run --project src/BestOnThePlanet.Forecast.Worker -c Release -- \
  publish-result --match-id demo-chess-1 --sport chess --outcome side_a
```

`GET /forecasts/{id}` gains a `score` with Brier, log loss and whether the sole favourite happened. If bookmaker odds were locked for that match, it also gains a `marketScore`. `GET /evaluation?sport=chess` aggregates every scored model, with calibration bins, and compares each model with the market.

The result body is `{ "matchId", "sport", "outcome" }`. `outcome` is `side_a`, `draw` or `side_b`. A cricket draw is rejected.

### Dead letter

`config/servicebus.json` sets `MaxDeliveryCount` to 3. An invalid body is abandoned, not dead-lettered by the worker. The broker moves it to the dead-letter sub-queue after the third delivery. That is the same count the Terraform sketch sets.

```bash
dotnet run --project src/BestOnThePlanet.Forecast.Worker -c Release -- \
  publish-raw --body 'not-json'

dotnet run --project src/BestOnThePlanet.Forecast.Worker -c Release -- dlq peek
dotnet run --project src/BestOnThePlanet.Forecast.Worker -c Release -- dlq replay --count 5
```

`dlq replay` reads the dead-letter sub-queue, sends a copy to `match-results`, and completes the dead-lettered copy.

Scoring is idempotent. The score table has a unique key on `(forecast, model)`. A duplicate delivery inserts nothing and the message is completed. The champion's score uses the probabilities that were locked, not a fresh prediction. A challenger is scored from the feature snapshot taken at lock time.

### One script

With compose up and the worker project already built:

```bash
bash scripts/e2e.sh
```

The script rejects a late forecast, locks one, publishes a result, waits until that forecast is scored, publishes `not-json`, and waits until `dlq peek` shows it.

### Tests and the backtest

```bash
dotnet test
```

The tests do not need Docker. They cover Glickman's example, Brier and log loss, the baseline, immutability, rejection after the start, promotion including a recorded refusal, duplicate scoring, dead-letter after max delivery on an in-memory broker, the read-only SQL guard, ML.NET probabilities, and the backtest split.

Regenerate the synthetic fixture and the report:

```bash
dotnet run --project src/BestOnThePlanet.Forecast.Worker -c Release -- generate-fixtures --output fixtures
dotnet run --project src/BestOnThePlanet.Forecast.Worker -c Release -- backtest --history fixtures/history.json --output reports
```

`fixtures/history.json` is fictional. `publication` is `synthetic-fixture` and `publicSite` is false. It is not a Lichess or Cricsheet dump. Names are `chess-p01` and `cricket-p01`. The backtest sorts each sport by start time, trains on a prefix, and tests the next window. The latest training start is strictly before the earliest test start, and no match id is in both. The ML.NET model is fit again on each prefix. Metrics in `reports/backtest.md` use the test windows only.

On this fixture the cricket challenger has a lower Brier and a lower log loss than the baseline. The chess challenger does not. That is a property of these made-up rows, not a claim about either sport. Promotion still requires the margin on locked forecasts, which the backtest does not invent. A locked forecast whose match id is in the fixture is refused, so a challenger is not scored on a row it trained on.

`dotnet ef` is a local tool (`.config/dotnet-tools.json`). `dotnet tool restore` installs it. The migration is `Persistence/Migrations`.

## Bookmaker odds

Odds are locked beside a forecast. They are decimal prices per outcome, a bookmaker name, a source string, and the time the price was captured. The capture time has to be before the match start, and the lock itself has to happen before the start. A late price is rejected with **409**. A second lock for the same match and bookmaker returns the original prices.

The stored probabilities have the margin taken out. The default is proportional normalisation: each raw price `1 / decimal` is divided by the sum. Shin's method is optional (`"method": "shin"`). It solves for an insider share and is there for a sensitivity check, not as the default. The overround is stored with the lock.

```bash
curl -s -X POST http://127.0.0.1:5080/odds \
  -H 'content-type: application/json' \
  -d '{
    "matchId": "demo-cricket-1",
    "sport": "cricket",
    "bookmaker": "fixture-book",
    "source": "manual",
    "capturedAt": "2026-11-16T09:00:00Z",
    "startsAt": "2026-12-01T09:00:00Z",
    "outcomes": [
      { "id": "side_a", "decimalOdds": 1.8 },
      { "id": "side_b", "decimalOdds": 2.1 }
    ]
  }'
```

A file import uses the same fields. JSON has a `rows` array. CSV columns are `matchId,sport,bookmaker,source,capturedAt,startsAt,method,outcome,decimalOdds`, one row per outcome.

```bash
dotnet run --project src/BestOnThePlanet.Forecast.Worker -c Release -- import-odds --file path/to/upcoming.json
```

`import-odds` uses the same clock as the API. A row whose match has already started is rejected and reported, and the rest of the file is still read. `fixtures/odds.json` is the backtest's historical file, so importing it today rejects every row. The backtest reads that file itself and does not lock those rows.

`fixtures/odds.json` is fictional, built from the synthetic ratings plus a 6% margin. It is not a bookmaker dump. `fixtures/odds-sample.csv` is a short cricket slice of the same idea.

When a result arrives, the worker scores the devigged market with Brier and log loss next to the champion and the challenger. A duplicate result does not add a second market score. `GET /evaluation` and `reports/backtest.md` compare them per sport: both scores, the difference (model minus market), a bootstrap 95% interval, the sample size, calibration bins for both, and a cumulative monthly trace. Negative means the model score is lower, which is better. The report says that beating the market is hard and that a small sample proves nothing. Chess has almost no bookmaker markets, so the benchmark is mainly for cricket. The chess rows in the fixture exist so the three-outcome shape can be tested.

### Sources Damon can choose later

This service does not download any of these. It does not scrape a bookmaker site, and it does not call an odds API. Each one has terms that need a fresh reading before anyone downloads a file or creates an account.

| Source | What it is | Caveat |
| --- | --- | --- |
| [football-data.co.uk](https://www.football-data.co.uk/) historical CSVs | Free match odds, mostly football. A few other sports appear in some files. | The site's terms allow personal use and ask for attribution. Republishing the files, or building a competing odds service, is not allowed. It is not a cricket feed. |
| Cricket odds in academic papers | A few papers release match-level prices under a data note. | The note usually forbids redistribution. Read that note. Cricsheet does not include bookmaker odds. |
| [The Odds API](https://the-odds-api.com/) | A paid JSON API across books, with a small free trial tier. | An API key is a secret and must not be committed. The terms restrict caching and redistribution. This prototype does not sign up. |
| Betfair historical data | Paid exchange tapes, not a traditional book. | A paid licence. Exchange prices are not the same object as bookmaker decimal odds. |
| OddsPortal, Flashscore, bookmaker sites | Pages of current prices. | Scraping is against their terms. Do not scrape them. |
| Chess | Almost no standing bookmaker market. | A world-championship match sometimes attracts a novelty book. Do not treat chess as a market benchmark. |

## HTTP surface

| Method | Path | |
| --- | --- | --- |
| `GET` | `/health/live`, `/health/ready` | Live is process up. Ready checks Postgres. |
| `POST` | `/forecasts` | Lock the champion forecast. |
| `GET` | `/forecasts/{id}` | The lock, plus the champion score once a result has been applied. |
| `GET` | `/models` | Versions, roles, and every promotion decision. |
| `POST` | `/models/promotions?sport=chess` | Compare the challenger with the champion and record the decision. |
| `GET` | `/evaluation?sport=chess` | Brier, log loss, accuracy and calibration per model, plus the market comparison. |
| `POST` | `/odds` | Lock decimal odds for one match. |
| `POST` | `/odds/import` | Lock a file of odds. Late rows are listed and not stored. |
| `GET` | `/odds?matchId=` | The locked prices and the devigged probabilities. |

The private compose file has no token and binds to localhost. Do not publish those ports. Public mode is the snapshot host in `Dockerfile.public`: admin, evaluation and price routes need `FORECAST_API_TOKEN`, and price data is not in the snapshot. See `docs/ai-showcase.md`.

## Observability

OpenTelemetry traces and metrics are registered on the API and the worker (`forecasts.locked`, `forecasts.rejected`, `results.scored`, `results.duplicate`, `messages.abandoned`, `promotions.decided`, plus an activity source).

- If `APPLICATIONINSIGHTS_CONNECTION_STRING` is set in the environment, the Azure Monitor exporter is switched on. No connection string is committed. `.env.example` leaves it empty.
- Otherwise, if `OTEL_EXPORTER_OTLP_ENDPOINT` is set, traces and metrics go to that collector.
- With neither set, the meters stay in-process. The service still starts.

## Why ML.NET, not Azure Machine Learning

Azure Machine Learning charges for a workspace and for the compute that trains and hosts a model. This prototype has to train on a laptop, with no subscription and no cluster. ML.NET fits the SDCA maximum-entropy model inside the API process, saves a zip on a local volume, and loads it with a prediction engine. The same OpenTelemetry pipeline can send traces to Application Insights later by configuration only, which is the part of Azure that is worth adding once there is a reason to pay for it. A hosted online endpoint would not change the locking rule or the score definitions, and it is not required to show the champion/challenger loop.

## Design choices

- **A separate database.** Schema `forecast_svc` in its own Postgres. The site keeps its own database and its own migrations. Partial unique indexes allow one champion and one challenger per sport, and any number of retired versions.
- **The lock is the forecast.** There is no update method. A repeat request returns the stored probabilities. The worker does not recompute the champion when the result arrives.
- **Challengers share the snapshot.** They are scored on the features frozen at lock time, on the matches the champion was scored on. Promotion refuses to mix different samples.
- **The broker owns the dead-letter policy.** The worker abandons poison messages. `MaxDeliveryCount` is 3 in the emulator config and in the Terraform queue. A replay command is the way back onto the queue.
- **The backtest is the leakage check.** The live challenger is fit on the synthetic fixture so the demo can score a second model. The report is the honest comparison, with a fresh fit per fold. Do not read it as a result on real games.
- **Startup migration is for this compose file.** A real deploy should migrate once per release. That is called out in `infra/terraform/README.md`.

## What is left for a real Azure deploy

The private sketch under `services/forecast/infra/terraform` is not the layout to apply. The public demonstration plan is `infra/azure`, described in `docs/ai-showcase.md`. It has not been applied. It does not create Postgres or Service Bus.

A proposed .NET test workflow is `ci/dotnet.yml.example`. It is not under `.github/workflows`.
