# Best on the Planet

Live rankings of who is the best on the planet **right now**. Each sport is a category. The score is current form: verified results inside a rolling window, with recency decay and strength of opposition. The all-time GOAT tab is not in this version.

This is milestone 1 of a personal project operated by Damon S in the United Kingdom. The source repository is [github.com/damonshetty/bestontheplanet](https://github.com/damonshetty/bestontheplanet). The launch categories are snooker, darts, cricket, Formula 1 and chess. Their scoring configs are **drafts**. The seeded names (Demo Player A and the rest) are fictional and can be removed with one command.

The public site asks search engines not to index it until `SITE_NOINDEX=false`.

## Stack

- Next.js (App Router) and TypeScript
- Payload CMS 3, inside this app, at `/admin`
- Postgres, via `DATABASE_URL`
- Local development: Postgres from `docker-compose.yml`
- Production: Supabase Postgres, same `DATABASE_URL`

There is no WordPress, no analytics and no third-party font host. Fraunces and Source Sans 3 are bundled.

## Setup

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

## Environment

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string. Local default matches `docker-compose.yml`. |
| `DATABASE_SSL` | `true` for Supabase. Leave `false` for local Docker. |
| `PAYLOAD_DB_PUSH` | `true` applies schema changes on boot. Use that locally. Set `false` in production and run migrations. |
| `PAYLOAD_SECRET` | Payload signing secret. Long and random. |
| `SITE_URL` | Public origin, no trailing slash. Used for canonicals and structured data. |
| `SITE_NOINDEX` | Anything other than exactly `false` sends `noindex` (meta and `X-Robots-Tag`) and an empty sitemap. Default on. |
| `ADMIN_EMAIL` | First admin user, created by `npm run seed` if none exists. |
| `ADMIN_PASSWORD` | At least 12 characters. |

Supabase: use the **direct** connection or the **session** pooler (port 5432). Do not use the transaction pooler (port 6543). Payload uses prepared statements and migrations, which that pooler rejects. Set `DATABASE_SSL=true`.

## Add a category

1. In the admin, open **Categories** and create a hub or a ranking.
2. Set the name, slug, parent hub and objectivity.
3. For a ranking, set the window, half-life and minimum activity, and paste a scoring config JSON. The shape is checked on save. Mark it `draft` until the weights are approved.
4. Create a **Methodology version**, link it to the category, and put the same config on the version. The recompute job runs the **version**, so later edits to the category do not silently change history.
5. Write a changelog line.
6. Add people and results, then recompute.

A new building block needs code and a test. A new category, input or weight does not.

## Log a result

Open **Results → Create**. The source URL is required. Status starts at **pending**. Pending, rejected, and verified-but-single-source rows do not affect a ranking.

To make a result count:

1. Check it against a second source and paste that URL.
2. Set the status to **verified**. The admin refuses to save a verified row with no second source.
3. Recompute the category.

The public person page lists verified results only, each with its source and the date it was checked.

## Forecasts

Draft 0.2.0 adds a Glicko-2 rating deviation, margin of victory, and sport adapters. The write-up is at `/methodology/forecasting` and on each methodology version. Predictions are a separate page at `/predictions`. `noindex` stays on.

```bash
npm run predict
npm run backtest
npm run retune
```

`npm run seed` creates fictional fixtures, locks a replay forecast for each past demonstration event, locks a forecast for five upcoming fictional fixtures, evaluates the replays, and runs one retune pass. A new model version is stored only when held-out log loss falls by at least 0.01 on at least two held-out events. Locked probabilities are not edited. `npm run clear-demo` removes the fictional fixtures, predictions, evaluations and demo models with the other demonstration rows.

## Quizzes and daily games

`/quizzes` has easy, medium and hard sets. Questions are stored in the **Quiz questions** collection. Ranking questions are built from the latest snapshot and cite that ranking page. Method questions cite `/methodology` or `/methodology/forecasting`. Demonstration questions are labelled. An editor lock stops the next sync from overwriting a row. `npm run seed` and `npm run recompute` sync unlocked questions.

`/games` serves one Higher or lower puzzle, one Order these 5 puzzle, and one Who's number 1 puzzle per UK date, from the same snapshots. Streaks, the sound switch and weekly calls live in the browser only. Sound is off until it is turned on. Weekly calls at `/games/picks` are scored against locked forecasts and results. There is no account and no leaderboard. `noindex` stays on.

## Recompute

```bash
npm run recompute -- --category snooker
npm run recompute -- --all
npm run recompute -- --category snooker --weekly
npm run recompute -- --category snooker --as-of 2026-10-24
```

The job writes a `ranking-snapshots` row (`recompute` or `weekly`) with the ranks, the provisional list, the methodology version and a fingerprint of the inputs. The same version and the same verified results produce the same order and scores. Movement is against the previous snapshot with an earlier `as of` date.

## Demonstration data

```bash
npm run clear-demo
```

That deletes people, events, results, snapshots and demonstration quiz questions. Method questions, categories and draft methods stay. `npm run seed` puts the demonstration back.

Do not invent real results to fill a page. If a figure was not published, leave it blank. Missing inputs are dropped and the other weights are rescaled.

## Optional importers

These do nothing unless you pass `--enable`. They never set a result to verified.

```bash
npm run import:cricsheet -- --enable --file match.json --source https://cricsheet.org/...
npm run import:lichess -- --enable --file games.ndjson
npm run import:wikidata -- --enable --file sparql.json --category chess
```

Add `--commit` to store rows. Without it, the script prints a dry run.

- Cricsheet is ODC-By. Credit Cricsheet when a row from it is kept.
- Lichess and Wikidata are CC0. Wikidata is an identifier lead, not a result. Wikipedia text is not copied.
- formula1.com, the ATP site, PDC and CueTracker are refused. Log those by hand from a page you are allowed to use, or from a licence.

## Checks

```bash
npm test
npm run lint
npm run typecheck
```

## Rebuild

From a new machine, with this repository and a Postgres backup (or an empty database plus `npm run seed`):

1. Install Node.js 22 and Docker.
2. Clone the repository and `npm install`.
3. Copy `.env.example` to `.env`. Set `DATABASE_URL`, `PAYLOAD_SECRET`, `SITE_URL`, `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Keep `SITE_NOINDEX=true` until launch is approved.
4. `docker compose up -d` for local Postgres, or point `DATABASE_URL` at Supabase and set `DATABASE_SSL=true` and `PAYLOAD_DB_PUSH=false`.
5. On a fresh production database: `npm run payload migrate`. Locally, `PAYLOAD_DB_PUSH=true` updates the schema on boot.
6. `npm run seed` on an empty editorial database. On a restored backup, skip the seed.
7. `npm run dev`, or `npm run build && npm run start`.
8. Sign in at `/admin` and confirm a ranking page renders.

Back up Postgres off the server. A local dump:

```bash
pg_dump "$DATABASE_URL" --format=custom --file=bestontheplanet.dump
pg_restore --clean --if-exists --dbname="$DATABASE_URL" bestontheplanet.dump
```

Do not commit `.env`, dumps, or media uploads.

## Not in this milestone

- People’s rank voting, weighting sliders, and accounts for readers
- Discourse comments, or any comments
- Sign-in beyond the Payload admin
- Hosting, Cloudflare, email, backups as a running job, and lifting `noindex`
- Legal pages with a postal address and ICO number (the about page says they are still to be supplied)
- Real results. The launch pages, including predictions, are a demonstration.
- The all-time GOAT tab
