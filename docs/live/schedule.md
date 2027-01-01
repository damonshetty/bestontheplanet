# Live forecast job

Private track only. The public site keeps the fictional demonstration and `noindex`. Real forecasts live in `data/live/track.json` (`publication: "private"`, `publicSite: false`). Owner approval sets a flag in that file. It does not publish a page.

## Schedule

This block is an example of the command. It is not installed as a server cron on a machine you own. The repository is public, so GitHub-hosted Actions minutes are free. `.github/workflows/chess-lock-check.yml` runs every 30 minutes, reads Lichess round `startsAt` times even while pairings are still empty, and fetches a round PGN only when that start is within four hours (imminent rounds first) or a locked game is waiting to be scored. If an unpaired round starts within 35 minutes and is still at least 6 minutes away, the same run waits up to 25 minutes and rechecks only those rounds about 5 minutes before `startsAt`. That recheck fetches the waiting round PGNs and does not list every broadcast again. If `main` moves before the push, the job reloads the new files and replays the Lichess scan it already collected. The held-out challenger walk stays on the nightly refresh, so this check can finish inside its timeout. A quiet run writes nothing. The workflow commits to `main` only when a pre-start forecast is locked, a finished lock is scored, or a cancelled round is voided.

A commit from that workflow is pushed with `GITHUB_TOKEN`, and GitHub does not start `on: push` workflows for those commits. After a real push on `main` from a scheduled run, or from a manual run with dry-run off, the same workflow calls `.github/workflows/pages-deploy.yml` with `deploy: true`, `site_url: https://bestontheplanet.org`, and the new commit SHA. That rebuilds the static snapshot and uploads it to Cloudflare Pages, so a new chess lock, score, or void appears on `https://bestontheplanet.org` without a manual deploy. A quiet run, a dry-run, or a run that did not push does not start Pages. Code merges to `main` still use the manual **Deploy static site to Cloudflare Pages** `workflow_dispatch`. Pages deploys share one concurrency group with `cancel-in-progress: false`, so a second rebuild waits instead of aborting an upload. The lock scan keeps its own concurrency group, so a Pages rebuild does not delay the next 30-minute check. Leave `BOTP_PAGES_ON_REFRESH` unset unless a human or PAT commit of the public forecast files should also deploy.

The nightly job also writes `src/lib/monitoring/calibration.json` (Brier, log loss, rolling windows, calibration bins and population stability). A push of that file to `main` runs `.github/workflows/calibration-alert.yml`, which uses the workflow `GITHUB_TOKEN` and `issues: write` only. It opens or updates one issue titled “Calibration drift monitor” when a PSI threshold is crossed on a large enough recent window (30 rows for cricket, 200 for chess) or a complete rolling Brier is more than 0.05 worse than the published walk-forward. A shorter chess window is insufficient data and does not open an issue. A manual run defaults to dry-run and does not call the API. There is no timer on that workflow.

The Azure job `caj-cricsheet-refresh` runs the same command, and it is off until `nightly_refresh_enabled` is set. The steps to turn it on, and the cost, are in [docs/azure-deploy.md](../azure-deploy.md). While that job is on, it is the writer of `data/live/track.json`. Do not also commit the track from a laptop in the same hour. The scoring is safe to repeat. The push is a fast-forward, so the two writers do not overwrite each other, and the job does not force-push. The job runs at 05:20 UTC. The Monday Pages check, if you turn that on, is 06:20 UTC and sees the commit. Leave `BOTP_SCHEDULED_PAGES` unset if you set `BOTP_PAGES_ON_REFRESH`, or Monday builds as well as the night's deploy.

Until the Azure job is on, scores and new locks are run locally and then committed with `npm run bake:forecasts`. After the 26 cricket forecasts were locked on 25 Oct 2026, nobody ran the job again until 1 Dec 2026; the 1 Nov `runs.jsonl` entry is the chess 0.3.0-draft promotion, not a scoring run. See [scoring-2026-12-01.md](scoring-2026-12-01.md).

When the nightly job is run, do it once a day after midnight UTC, so a cricket match dated today has already passed the lock deadline and yesterday’s results are in the open files. Chess pairings that appear later the same day are locked by the 30-minute check, and only while `now` is still strictly before the round `startsAt`.

```cron
20 6 * * * cd /path/to/bestontheplanet && /usr/bin/npm run live >> /var/log/bestontheplanet-live.log 2>&1
```

06:20 UTC is the example for `npm run live`. That command is safe to run twice: an existing locked prediction is not replaced, an evaluation is written once, and a model version is promoted once. The Azure nightly refresh does not retune, so it does not promote and it does not replace a champion's published held-out figure. The public forecast pages read a baked snapshot of `data/live/track.json`; they do not call this job themselves.

## What one run does

1. Refresh the three Cricsheet men’s international zips (`--refresh`) and rebuild `data/backtests/cricket.json`. Each row keeps its source URL and checked-on date.
2. Read [Lichess broadcast/top](https://lichess.org/api/broadcast/top) (CC0), including the past page. Finished classical rounds from the last 14 days, with both players at or above 2500 Elo, are merged into `data/backtests/chess.json`. Future rounds become fixtures only when the PGN names White and Black. A chapter with no players is counted as awaiting pairings and is not locked. A locked chess game is also looked up from its own round PGN, so a finished match still scores after the event leaves the active list. FIDE clocks such as `120'/40m + 30'/end` count as classical.
3. Read `data/live/admin-fixtures.json`. That file is how an admin enters a cricket international, or a chess game Lichess has not paired yet.
4. Lock one prediction per open fixture that does not already have a locked forecast, and only when `now` is strictly before `startsAt`. New locks use the Glicko-2 champions `cricket-0.3.0-draft` and `chess-0.4.0-draft`. A fixture that was already locked keeps that row. A start that has already passed is marked `lockMissed` and is not backfilled.
5. When a scoreable result matches a fixture, write Brier, log loss, accuracy and the favourite’s calibration bin. The prediction row is not edited. The scoreboard groups those evaluations by model version.
6. `npm run live` then retunes K, half-life and recent weight on the held-out tail. It promotes a new version only when held-out log loss improves by at least 0.01 on at least two rows, and only that promotion writes a new held-out. A grid that stays under the bar leaves the stored champion figure unchanged. Locked predictions stay on the model that issued them. The nightly refresh skips this step. The published chess 0.3.0 and cricket 0.2.0 held-out scores stay the figures in the frozen reports.
7. The nightly refresh incrementally updates the saved cricket model state in `data/live/elo-cricket.json` and `data/live/glicko-cricket.json` from any newly completed cricket results, including before a new lock. It applies only matches after each file's `asOfDate`, leaves the batch-fit challenger weights unchanged, keeps the live champion `cricket-0.3.0-draft`, still updates the retired Elo state, and does not rewrite locked probabilities.

The run log is `data/live/runs.jsonl`, one JSON object per run. Locks are written to the track before the retune grid starts, so a stopped retune does not drop them. The nightly job also rewrites `src/lib/monitoring/calibration.json` and `services/forecast/snapshot/public.json` in the same commit as the track, and it commits the incrementally updated cricket Elo and Glicko-2 state files when those ratings move.

The logistic challenger is not part of this run. `npm run challengers` can write a local shadow at `data/live/challengers.json` (gitignored) and refreshes the committed page snapshot. It does not edit the track. Promotion of that challenger is manual only. See [challengers.md](challengers.md).

## Commands

```bash
npm run live
npm run live:chess-lock -- --dry-run
npm run live:report
npm run live:fixture -- --sport cricket --id nz-ind-t20-2026-10-27 --name "New Zealand vs India, 3rd T20I" --starts 2026-10-27T00:00:00.000Z --a "New Zealand" --b India --home "New Zealand" --format t20 --event "India tour of New Zealand" --venue "Wellington Regional Stadium" --source "https://en.wikipedia.org/wiki/International_cricket_in_2026%E2%80%9327"
npm run live:approve -- --note "Checked the private track."
```

`live:fixture` only edits the admin file. The next `npm run live` locks the row if the start is still ahead. `live:approve` sets `ownerApproved` and leaves `publicSite: false` and `noindex: true`.

`--skip-import`, `--skip-discover` and `--skip-retune` replay one step of `npm run live`. The nightly refresh always skips retune.

## Cricket fixtures in this file

Checked on 2026-10-25 against the English Wikipedia article [International cricket in 2026–27](https://en.wikipedia.org/wiki/International_cricket_in_2026%E2%80%9327), CC BY-SA 4.0. The article has dates and venues and no clock time. `startsAt` is 00:00 UTC on that date, which is before a morning start in New Zealand, Namibia, the UAE, Bangladesh and South Africa. Matches whose UTC day had already started on the check (25 October) were left out.

Contains information from Cricsheet (https://cricsheet.org/) which is made available under the ODC Attribution License (https://opendatacommons.org/licenses/by/1.0/). Lichess broadcasts are CC0.

## Honest limits

The cricket champion is still 0.2.0-draft. That model has no home term and no draw. A Test draw is stored by Cricsheet and is not scored. The 26 cricket predictions locked before 1 Nov 2026 stay on 0.2.0-draft. Chess’s champion is 0.3.0-draft from that date: White +80, ν0 2.4, slope 1.5, fit on earlier games, narrow grid. A new chess lock uses that model. An existing lock is not rewritten. On 25 October 2026 the classical rounds in the broadcast list had empty chapters, so those first locked rows are the cricket fixtures.

The four chess locks from 7–11 December 2026 are the Sindarov–Gukesh World Championship games. Games 11–13 were played and are scoreable once the FIDE clock is accepted. Game 14 was never played: Lichess removed that round after the match ended, so the lock stays on the track and the fixture is void rather than scored.
