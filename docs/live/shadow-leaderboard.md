# Shadow leaderboard: champion against challenger

The champion stays the official forecast. The logistic regression challenger from the draft PR #55 runs beside it in shadow. Its forecasts are locked next to the champion's, scored on the same results, and never shown as the official forecast.

## Nightly shadow run

The nightly refresh runs the shadow pass after the champion job has locked new forecasts and scored settled ones (`runShadowPass` in `src/lib/shadow/run.ts`).

1. **Feature rows.** `data/live/challenger-features.json` caches the challenger's pre-match rows: the champion's blended rating gap, the home flag and the outcome, each using results from earlier dates only. It is built once with `npm run shadow:features`, which walks the full history and takes tens of minutes. The committed cache holds cricket rows from 1 January 2019 (the champion's rating window is 12 months, so each later gap uses the same history as the full record) and all chess rows. Each night the pass only adds rows for results dated after `coveredThrough`, which takes seconds.
2. **Shadow lock.** For every fixture that has a champion lock and has not started, and has no shadow forecast yet, the challenger is fitted on rows dated strictly before the UK start date and its probabilities are written to `data/live/shadow-leaderboard.json`. A shadow forecast is written once. It is never rewritten, and a fixture that started before shadow forecasts began is left out rather than backfilled, so no shadow forecast can use a result it should not have seen. Each shadow row has `official: false`.
3. **Scoring.** When the champion evaluation for that fixture exists, both forecasts are scored on the same result with the same log loss and multiclass Brier definitions as the track record. A score is written once.
4. **Leaderboard.** Per sport, the ledger stores log loss and Brier score for all paired forecasts and for the last 30 and last 90, plus calibration bins for each model. A rolling window is marked incomplete until it has that many forecasts.

The pass writes only `data/live/shadow-leaderboard.json` and, when new results arrive, `data/live/challenger-features.json`. It never writes `data/live/track.json`, the backtest files or the public forecast snapshot. If the pass fails, the failure is reported in the refresh summary and the champion refresh carries on.

The old refresh image that still runs `retune` on Azure does not contain this code, so nothing changes on the live job until a new image is built and deployed, which needs Damon's approval.

## Promotion gate

The gate is a readiness check, not a promotion.

- The challenger is **eligible** only when at least 30 paired shadow forecasts have resolved and its log loss is at least 0.01 below the champion's over all paired forecasts.
- Below 30 resolved forecasts the status is `insufficient-sample`. With enough forecasts but a gain under 0.01 it is `not-eligible`.
- Eligible means a person may review it. It does not promote anything. Every gate result has `autoPromoted: false` and `promotion: "manual-only"`.
- A human sign-off is recorded with `npm run shadow:sign-off -- --sport cricket --decision approve --by "Name" --note "Why"`. An approval is refused unless the gate says eligible. Even an approval does not change the champion: that stays a separate manual edit, which must not alter a locked forecast.
- Every gate status change and every sign-off is appended to `decisions` in the ledger, and shown on the page.

## Page

`/calibration` shows champion against challenger for each sport: sample size, log loss and Brier score over the rolling windows, calibration bins, locked shadow forecasts waiting for a result, promotion readiness and the decision history. It is noindex in the page metadata, the response header and the static `_headers` file.

## Checks

- `npm test` includes `src/lib/shadow/ledger.test.ts`.
- `npm run shadow:check` copies the data files to a temporary folder, runs the shadow pass twice, and fails if a shadow forecast changes, if the track or backtest files change, or if the gate stops being manual-only. CI runs it in the `check` job.
