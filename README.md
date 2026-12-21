# Best on the Planet

Live, current-form rankings of who is the best in a field **right now**. Each sport is a category. The public score is built from verified results inside a rolling window, with recency decay and strength of opposition.

This is a personal, pre-launch project by Damon Shetty, operated in the United Kingdom. The repository is [github.com/damonshetty/bestontheplanet](https://github.com/damonshetty/bestontheplanet). It is intended as a portfolio piece as well as a product. The planned launch categories are snooker, darts, cricket, Formula 1 and chess. Their scoring configs are still **drafts**. The seeded names (Demo Player A and the rest) are fictional and can be removed with one command.

Search engines may index `/`, `/methodology` and `/about`. `/methodology` also covers the pages under it. Other paths stay noindex until they are added to `INDEXABLE_PATHS`. `SITE_NOINDEX=all` (or `true`) forces every page noindex again.

## Architecture

The app is a Next.js App Router project with Payload CMS 3 running in-process at `/admin`. Production is started with a custom Node server (`server.mjs`), not `next start`, so the process can record the real socket address for rate limiting and ignore a client-supplied `x-forwarded-for`. Postgres is the only database: Docker Compose locally, or Supabase in production, both through `DATABASE_URL`.

```mermaid
flowchart LR
  Browser --> Server["server.mjs"]
  Server --> Next["Next.js App Router"]
  Next --> Payload["Payload CMS 3 /admin"]
  Payload --> Postgres["Postgres"]
  Jobs["CLI jobs: seed, recompute, predict, backtest, import"] --> Payload
  Postgres --- Local["Local: Docker Compose"]
  Postgres --- Remote["Production: Supabase"]
```

There is no WordPress, no analytics, and no third-party font host. Fraunces, Source Sans 3 and Barlow Condensed are bundled.

`npm start` runs `server.mjs`, so a host must support a custom Node server. Vercel will not run this entry point as-is.

## Ratings

A published point rating is maintained with an Elo update so the K factor stays a parameter that backtests can tune. Alongside that, a Glicko-2 rating deviation (RD) and volatility (σ) track **uncertainty**. Forecasts shrink a rating gap with that deviation, so a long layoff pulls a probability toward even rather than leaving a stale rating fully confident. The one-period Glicko-2 update matches Glickman's worked example (τ = 0.5).

The ranking itself is current form, not an all-time list. A recompute writes a `ranking-snapshots` row (`recompute` or `weekly`) with the ranks, a provisional list, the methodology version and a fingerprint of the inputs. The same version and the same verified results produce the same order and scores. Movement is against the previous snapshot with an earlier `as of` date. The all-time GOAT tab is not in this version.

## Prediction engine

Forecasts are a separate pipeline from the public ranking. `/predictions` and anonymous reads of forecast rows stay off unless `BOTP_PUBLIC_FORECASTS` is exactly `on`. The static Pages build turns it on and bakes the forecast pages from repo files (`npm run bake:forecasts`); see `docs/static-export.md`. The method note is at `/methodology/forecasting` and the technical backtest write-up at `/methodology/backtests`.

- A forecast is locked before the fixture starts. Locked probabilities, ratings used and the model version cannot be edited.
- Replay forecasts, used in backtests, see only results dated before the fixture, then lock. They are labelled as replays, not live tips.
- Once a result is in, the locked forecast is scored with multiclass Brier score and log loss (and a sole-pick accuracy that ignores ties for the favourite).
- `npm run predict`, `npm run backtest` and `npm run retune` run this loop. A new model version is stored only when held-out log loss falls by at least 0.01 on at least two held-out events. Promotion of a model to the public forecast page is a separate decision; some later study versions remain unpromoted.

Prediction pages stay `noindex`. They are not on the default allowlist, and the page sets `indexable: false`.

## Data sources and licensing

Only free, licensed sources are imported, and only when you pass `--enable`. Importers never set a result to verified. A row counts in a ranking only after a second source URL is present and a moderator sets the status to **verified**.

```bash
npm run import:cricsheet -- --enable --file match.json --source https://cricsheet.org/...
npm run import:lichess -- --enable --file games.ndjson
npm run import:wikidata -- --enable --file sparql.json --category chess
```

Add `--commit` to store rows. Without it, the script prints a dry run.

- **Cricsheet** is ODC-By. Credit Cricsheet when a row from it is kept.
- **Lichess** and **Wikidata** are CC0. Wikidata is an identifier lead, not a result. Wikipedia text is not copied.
- formula1.com, the ATP site, PDC and CueTracker are refused. Those sports have to be logged by hand from a page you are allowed to use, or from a licence.

Do not invent real results to fill a page. If a figure was not published, leave it blank. Missing inputs are dropped and the other weights are rescaled.

## Search indexing and demonstration data

Indexing is an allowlist. The code default is `/`, `/methodology` and `/about`. `/` matches only the homepage. Any other entry also matches everything under it, so `/methodology` opens the forecasting and backtest write-ups and each published method page. Set `INDEXABLE_PATHS=/,/methodology,/about,/cricket` (and `/chess` the same way) to open a ranking section, then rebuild. `SITE_NOINDEX=all` or `true` forces every page noindex again (meta robots, `X-Robots-Tag`, `Disallow: /`, empty sitemap). While the allowlist is on, `/robots.txt` allows crawling so a noindex page can still be fetched, and `/sitemap.xml` lists only the indexable URLs that pass the content gates. A local copy of `.env.example` keeps `SITE_NOINDEX=true`. The Cloudflare Pages snapshot unsets it.

People, results, quiz questions, prediction models and several related collections carry an `isDemo` flag. `npm run seed` creates a fictional demonstration, including locked replay forecasts, so the UI can be reviewed without real results.

```bash
npm run clear-demo
```

That deletes demonstration people, events, results, snapshots, fixtures, predictions, evaluations, demo models and demonstration quiz questions. Method questions, categories and draft methods stay. `npm run seed` puts the demonstration back.

A public build (`SITE_NOINDEX=false`) runs the `prebuild` script (`src/scripts/demo-guard.ts`). If any demo record is still in the database, or a test official-ranks file is present, the build fails. The site is therefore not supposed to ship fictional rows to a public, indexable deployment.

## Tests and checks

GitHub Actions runs `.github/workflows/ci.yml`, including the MCP eval gate. Locally:

```bash
npm test          # Vitest
npm run lint      # ESLint
npm run typecheck # tsc --noEmit
```

The suite covers the rating and forecast maths (including Glicko-2, Brier and log loss), locking, retune promotion rules, importers, search, the demo guard, and the sitemap's noindex behaviour.

## Prompt release gate

The rankings `ask` prompt and its model settings are versioned under `services/mcp/prompts`. CI compares each eval run with `services/mcp/eval/baseline.json` and fails if a release metric drops. The dated scorecard from the 2026-12-06 run is [services/mcp/eval/reports/2026-12-06.md](services/mcp/eval/reports/2026-12-06.md). How the gate works is in [docs/eval-release-gate.md](docs/eval-release-gate.md).

## Local setup

Requirements: Node.js 22, npm, and Docker (or any Postgres 16 you point `DATABASE_URL` at).

```bash
cp .env.example .env
# Set PAYLOAD_SECRET and ADMIN_PASSWORD. Do not commit .env.

docker compose up -d
npm install
npm run seed
npm run dev
```

The app is at [http://127.0.0.1:4317](http://127.0.0.1:4317). The admin is at [http://127.0.0.1:4317/admin](http://127.0.0.1:4317/admin). Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`.

`npm run seed` creates the admin user, the launch categories, draft methods, and the fictional demonstration. It then recomputes each launch category twice (1 September 2026, then 24 October 2026) so the latest page has movement against the earlier snapshot.

### Environment

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string. Local default matches `docker-compose.yml`. |
| `DATABASE_SSL` | `true` for Supabase. Leave `false` for local Docker. |
| `PAYLOAD_DB_PUSH` | `true` applies schema changes on boot. Use that locally. Set `false` in production and run migrations. |
| `PAYLOAD_SECRET` | Payload signing secret. Long and random. |
| `SITE_URL` | Public origin, no trailing slash. Used for canonicals and structured data. |
| `SITE_NOINDEX` | Kill switch. `all`, `force`, `true`, `on`, or `1` noindexes every page. Unset uses `INDEXABLE_PATHS`. |
| `ADMIN_EMAIL` | First admin user, created by `npm run seed` if none exists. |
| `ADMIN_PASSWORD` | At least 12 characters. |

Supabase: use the **direct** connection or the **session** pooler (port 5432). Do not use the transaction pooler (port 6543). Payload uses prepared statements and migrations, which that pooler rejects. Set `DATABASE_SSL=true`.

Public results logging, contributor credit, reviewer credit and the embeddable widget are off unless their `BOTP_*` variables are set to exactly `on`.

### Recompute and rebuild

```bash
npm run recompute -- --category snooker
npm run recompute -- --all
npm run recompute -- --category snooker --weekly
npm run recompute -- --category snooker --as-of 2026-10-24
```

From a new machine, with this repository and a Postgres backup (or an empty database plus `npm run seed`):

1. Install Node.js 22 and Docker.
2. Clone the repository and `npm install`.
3. Copy `.env.example` to `.env`. Set `DATABASE_URL`, `PAYLOAD_SECRET`, `SITE_URL`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Keep `SITE_NOINDEX=true` on a private local preview. The Pages snapshot leaves it unset so the default allowlist (`/`, `/methodology`, `/about`) is indexable.
4. `docker compose up -d` for local Postgres, or point `DATABASE_URL` at Supabase and set `DATABASE_SSL=true` and `PAYLOAD_DB_PUSH=false`.
5. On a fresh production database: `npm run payload migrate`. Locally, `PAYLOAD_DB_PUSH=true` updates the schema on boot.
6. `npm run seed` on an empty editorial database. On a restored backup, skip the seed.
7. `npm run dev`, or `npm run build && npm run start`.
8. Sign in at `/admin` and confirm a ranking page renders.

Back up Postgres off the server. Do not commit `.env`, dumps, or media uploads.

## Project status

This is milestone 1 and is **not launched**. The launch category pages, including predictions, are still a demonstration until real, sourced results are loaded and `clear-demo` has been run. Hosting, DNS, a production database, legal pages with a postal address and ICO number, and lifting `noindex` are not in the repo yet and need a separate, explicit decision.

Also not in this milestone: People’s rank voting, reader accounts, comments, and the all-time GOAT tab.

Adding a category, input or weight is an editorial change in the admin (a methodology version holds the config so later edits do not silently rewrite history). A new building block still needs code and a test.
