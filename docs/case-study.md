# Case study: Best on the Planet (bestontheplanet.org)

A one-person build by Damon Shetty, with AI agents as the build and review team. This page is for recruiters and hiring managers, including applications for HMCTS Forward Deployed Software Engineer roles. Everything in it can be checked in this repository; anything not merged or not built yet is marked as such.

**Status (15 Nov 2026):** the app runs locally. It is not deployed. Every page is `noindex` (`SITE_NOINDEX` is on unless set to exactly `false`). Legal pages with a postal address and ICO number are not in the repo yet. Launch category pages are still a demonstration until real, sourced results are loaded and `npm run clear-demo` has been run. The repository is private: [github.com/damonshetty/bestontheplanet](https://github.com/damonshetty/bestontheplanet).

## The problem

Most “best of” lists are either all-time tallies, editorial opinion, or popularity contests. They go stale, they rarely say how sure they are, and they are hard to audit. Best on the Planet answers a narrower question, one field at a time: **who is best right now**, on verified results, with the method written down.

The planned launch fields are snooker, darts, cricket, Formula 1 and chess. Their scoring configs are still drafts. A People’s rank (opinion voting) is sketched as a labelled empty panel and is not switched on; it is designed never to change the algorithm rank.

## Design decisions

- **Current form, not an all-time list.** Each ranking uses verified results inside a rolling window, with a half-life so older results weigh less, and with strength of opposition. Missing inputs are dropped and the other weights are rescaled; they are never stored as zero.
- **A versioned method, not a silent edit.** A category points at a methodology version. The recompute job runs the config stored on that version, so the same version and the same verified results always produce the same order and scores. Changing weights means a new version and a changelog line, not an in-place edit of the live config.
- **Uncertainty is first-class.** A published point rating is maintained with an Elo update (the K factor stays a parameter that backtests can tune). Alongside that, a Glicko-2 rating deviation (RD) and volatility (σ) track how sure the rating is. Forecasts shrink a rating gap with that deviation, so a long layoff pulls a probability toward even rather than leaving a stale rating fully confident. The one-period Glicko-2 update matches Glickman’s worked example (τ = 0.5).
- **A result does not count until it is checked.** A source URL is required. Status starts at pending. Pending, rejected, and verified-but-single-source rows do not affect a ranking. A second source URL must be present before a row can be marked verified. Importers (Cricsheet, Lichess, Wikidata) never set a result to verified.
- **Licensed data only.** Only free, licensed sources are imported, and only when you pass `--enable`. Cricsheet is ODC-By; Lichess and Wikidata are CC0. Wikidata is an identifier lead, not a result. Wikipedia text is not copied. Sites that have not been cleared (for example formula1.com, the ATP site, PDC, CueTracker) are refused by the importer policy.
- **Demo data cannot ship to a public, indexable site.** People, results, quiz questions, prediction models and related records carry an `isDemo` flag. `npm run seed` creates a fictional demonstration so the UI can be reviewed. A public build (`SITE_NOINDEX=false`) runs a prebuild guard and fails if any demo record, or a test official-ranks file, is still present.
- **The public site stays hidden until launch is approved.** `SITE_NOINDEX` defaults to on. Anything other than exactly `false` sends `noindex` (meta robots and an `X-Robots-Tag` header) and a sitemap that robots.txt does not advertise.
- **Public writes are off by default.** Log-a-result, propose-a-category, contributor credit, reviewer credit and the embeddable widget are off unless their `BOTP_*` switch is set to exactly `on`. Nothing a contributor sends is auto-published; that rule is a constant in code, not an environment flag.
- **A custom Node server, not a platform default.** `npm start` runs `server.mjs`, so a host must support a custom Node process. The server records the real socket address for rate limits and ignores a client-supplied `x-forwarded-for` unless `TRUSTED_PROXY=on`. Vercel will not run this entry point as-is.

## Architecture

- **Next.js 16** (App Router) with **Payload CMS 3** in the same app. Payload provides the admin UI at `/admin`, collections, hooks, access control, and REST/GraphQL APIs.
- **Postgres** is the only database: Docker Compose locally, or Supabase in production, both through `DATABASE_URL`. Schema changes go through reviewed migrations. `PAYLOAD_DB_PUSH` is recorded as `false` for production; `true` would push schema changes on boot.
- Public pages live under `src/app/(frontend)/`. Scoring, forecasts, importers and guards live under `src/lib/` and `src/importers/`. Editorial types are Payload collections in `src/collections/`.
- CLI jobs (`npm run seed`, `recompute`, `predict`, `backtest`, `import:*`, `clear-demo`, and others) talk to Payload, not to the browser.
- There is no analytics, no advertising, and no third-party font host. Fraunces, Source Sans 3 and Barlow Condensed are bundled.

## Rating and prediction engine

The public ranking and the forecast pipeline are separate. Forecast pages live at `/predictions` and `/methodology/forecasting`.

- A recompute writes a `ranking-snapshots` row (`recompute` or `weekly`) with the ranks, a provisional list, the methodology version and a fingerprint of the inputs. Movement is against the previous snapshot with an earlier as-of date.
- A forecast is **locked before the fixture starts**. Locked probabilities, the predicted score, the ratings used, the model and the lock time cannot be edited (`src/lib/predictions/locking.ts`).
- Replay forecasts, used in backtests, see only results dated before the fixture, then lock. They are labelled as replays, not live tips.
- Once a result is in, the locked forecast is scored with **multiclass Brier score** and **log loss**, plus a sole-pick accuracy that ignores ties for the favourite (`src/lib/predictions/metrics.ts`).
- `npm run predict`, `npm run backtest` and `npm run retune` run this loop. A new model version is stored only when held-out log loss falls by at least 0.01 on at least two held-out events (`promotionAllowed` in `src/lib/predictions/tune.ts`). Promotion of a model to the public forecast page is a separate decision; some later study versions remain unpromoted.
- Offline studies on Cricsheet and Lichess, and method notes for 0.3.0 and 0.3.1, are in `data/backtests/` and `docs/backtests/`. Forecasts are not treated as a public, approved product yet.

## Safety gates

| Gate | What it does |
| --- | --- |
| `SITE_NOINDEX` | Default on. Meta robots, `X-Robots-Tag`, and robots.txt `Disallow: /` until it is set to exactly `false`. |
| Demo guard | `src/scripts/demo-guard.ts` (and `src/lib/guards/demo-guard.ts`) fails a public build if demo records, demo-named rows, or test official-ranks files are present. |
| Verification | A ranking only uses verified results with a second source. Importers leave rows pending. |
| Feature switches | Public forms, the widget and reviewer credit stay off unless set to exactly `on`. Submissions are always queued. |
| Index thresholds | **Not on `main` at the time of writing.** Open pull request [#26](https://github.com/damonshetty/bestontheplanet/pull/26) adds a minimum-content gate used once `SITE_NOINDEX` is lifted: a ranking page needs at least 8 non-demo board entries and 15 verified non-demo results; a person page needs 3 verified non-demo results; demo records are never indexable; search, compare, games, quizzes, widgets, predictions and the public forms stay noindex. |

## Tests and checks

This pull request adds a GitHub Actions workflow (`docs/github-actions-ci.yml`) that runs `npm ci`, `npm run typecheck`, `npm run lint` and `npm test` on push and pull requests. It uses only dummy environment values and no repository secrets. Moving the file to `.github/workflows/ci.yml` is the remaining step to turn the checks on in GitHub. The unit tests do not need a live database; any job that talks to Postgres (seed, recompute, and so on) is not part of CI.

Locally, the same commands are:

```bash
npm test          # Vitest, `src/**/*.test.ts`
npm run lint      # ESLint
npm run typecheck # tsc --noEmit
```

On 15 Nov 2026 this branch ran **227 tests in 52 files: 227 passed, 0 failed**, plus a clean typecheck and lint. The suite covers the rating and forecast maths (including Glicko-2, Brier and log loss), locking, retune promotion rules, importers, search, contributor intake, the demo guard, and the sitemap’s noindex behaviour.

## Trade-offs

- **Fewer, stricter inputs over a wide scrape.** Official sites without a licence are refused, so some launch sports cannot be filled from an importer and have to be logged by hand from a source that is allowed, or from a licence still to be agreed.
- **Locked forecasts over late edits.** A tip cannot be quietly improved after the event starts. The cost is operational: the lock has to happen before the start time, and a bad lock stays on the record.
- **Demo data in the seed, with a hard stop before indexing.** This makes the UI reviewable without inventing “real” results, but a public launch still needs a clean database and a passing demo guard.
- **A custom server over a standard serverless host.** Rate limits can use the real socket address, and `x-forwarded-for` is not trusted by default. The cost is that Vercel will not run `server.mjs` as-is, and the production host has to be chosen with that in mind.
- **Keeping forecasts off the public, indexable surface for now.** The engine and backtests exist; publishing them as advice is a separate decision.

## What is next

None of the following is done in this repository yet, and each needs Damon’s own yes:

- A host (the custom Node server rules out a straightforward Vercel deploy), a staging copy, scripted deploy and rollback, and verified backups.
- Loading real chess (Lichess) and cricket (Cricsheet) results, clearing demonstration data, and recomputing.
- Legal pages with a postal address and ICO number.
- Merging the sitemap and index-threshold work in pull request #26, then — only when he approves — lifting `SITE_NOINDEX`.
- A decision on whether forecasts stay private or are shown as a model in testing.

Also not in this milestone: People’s rank voting, reader accounts, comments, and an all-time GOAT tab.

## Run it locally

See [README.md](../README.md). On current `main` the local steps are under **Setup**. The employer-facing README rewrite lives in open pull request [#25](https://github.com/damonshetty/bestontheplanet/pull/25).

## Private .NET forecast prototype

A local C# service under `services/forecast/` is a portfolio sketch of how a locked forecast could run beside this site. It is not deployed. It does not change the Next.js app, the Railway go-live path, or `SITE_NOINDEX`, `BOTP_READONLY` and `BOTP_ENABLED_SPORTS`.

The API locks a win/draw/loss forecast for chess, or a win/loss forecast for cricket, and only before the match starts. A worker scores that lock once, with multiclass Brier and log loss, when a result arrives on a local Azure Service Bus emulator. A Glicko-2 expected-score baseline stays champion until an ML.NET challenger beats it on both scores, by a configured margin, on the same locked forecasts. The backtest uses a synthetic fixture and a rolling train/test split. Real Lichess and Cricsheet rows stay in the existing offline studies.

ML.NET is used instead of Azure Machine Learning so training stays in-process, with no paid workspace or compute cluster. The same service can lock bookmaker decimal odds before the start, strip the overround, and score those implied probabilities with Brier and log loss next to the champion and the challenger. The comparison carries a bootstrap interval and says plainly that beating the market is hard and that a small sample proves nothing. Chess barely has a bookmaker market, so that benchmark is for cricket. Odds are imported from a file. Nothing is scraped and no odds API is called. The Terraform under `services/forecast/infra/terraform` sketches Container Apps, a Basic Service Bus queue and its dead-letter sub-queue, Key Vault, Application Insights and a Log Analytics resource group. It has not been planned or applied. Nothing in the service is linked from the public site. How to run it is in `services/forecast/README.md`.
