# Real-data backtest, October 2026

Methodology **0.2.0-draft**. Checked on **2026-10-25**. The numbers below are the walk-forward run stored in `data/backtests/report.json`. Charts: `/opt/cursor/artifacts/calibration-cricket.png` and `/opt/cursor/artifacts/calibration-chess.png`.

Study version **0.3.0-draft** (home advantage, format ratings, Test draws, fitted chess ν and White’s first move) is compared with a fresh 0.2.0 run on the same files in [method-0.3.0-2026-10.md](method-0.3.0-2026-10.md). The live champion was left on 0.2.0-draft. The chess file later gained three broadcast games (2,267 in the table below, 2,270 in the comparison).

This file is an offline accuracy study. The public site still serves the fictional demonstration and keeps `noindex` unless `SITE_NOINDEX` is exactly `false`. The JSON datasets are marked `publication: "backtest-only"` and `publicSite: false`. The site code does not import `data/backtests/` or `src/lib/backtests/`.

## Sources

| Sport | Licence | What was used | Window | Checked on |
| --- | --- | --- | --- | --- |
| Cricket | ODC-By v1.0 | Cricsheet men’s international JSON: Tests, ODIs, T20Is | First match day 2023-10-01 through 2026-10-14 (import upper bound 2026-10-25) | 2026-10-25 |
| Chess | CC0 | Lichess broadcast PGN for named elite events | Game dates 2023-10-12 through 2026-08-10 (same import bounds) | 2026-10-25 |

Every stored row has its own `sourceUrl` and `checkedOn`. `secondSourceUrl` is null on the stored row. The study loader copies `sourceUrl` into the in-memory engine row so the existing “verified and sourced” gate can run. That copy is the same open-data file, recorded once.

Downloads that forbid scraping or non-commercial reuse were left alone: World Snooker / WST, the PDC, the ATP, formula1.com, CueTracker, Jolpica, and OpenF1. No bookmaker prices were used.

### Cricsheet attribution

Contains information from Cricsheet (https://cricsheet.org/) which is made available under the ODC Attribution License (https://opendatacommons.org/licenses/by/1.0/).

That sentence is also stored on the dataset and on each cricket row, which is the notice in section 4.3 of the Open Data Commons Attribution License. Cricsheet withholds some Afghanistan matches: https://cricsheet.org/article/explanation-for-withholding-of-afghanistani-matches. Those matches are absent here.

Packs, each row’s source URL is the zip plus `#` and the Cricsheet match id:

- https://cricsheet.org/downloads/tests_male_json.zip (896 files in the pack)
- https://cricsheet.org/downloads/odis_male_json.zip (2,596 files)
- https://cricsheet.org/downloads/t20s_male_json.zip (3,627 files)

`t20s_male` is official men’s T20 internationals. League and women’s files were not downloaded. Of 7,119 files, 4,886 sit before 2023-10-01 or after the import day, which leaves 2,233 matches.

### Lichess

Lichess publishes its database under CC0: https://lichess.org/ and https://lichess.org/api. The sample is broadcast PGN, not the monthly game dump and not the online classical leaderboard. The importer searched 81 broadcasts whose names match a fixed list of elite events (Candidates, world championships, Tata Steel Masters, Norway Chess, Sinquefield, Superbet, Grand Swiss, the 2024 Olympiad, World Cup, Qatar Masters, and a short list of other classical events). Rapid, blitz, armageddon, bullet, Chess960, and youth or amateur tour names were skipped before parsing.

Games kept: both headers show an Elo of at least 2,500, the clock is classical, the game has a result and a date inside the window. The cap was 2,500 games; the floor stayed 2,500 and the file holds 2,267 games, so the cap did not drop anyone. Parse skips, from the import log: 9,391 below 2,500, 1,683 not classical, 1,257 missing an Elo, 793 missing a date, 284 unfinished, 8 unusable player names. Forty-six broadcasts contributed at least one kept game. Each row’s `sourceUrl` is the Lichess broadcast game URL.

## How a row becomes a forecast

`npm run backtest:real` reads `data/backtests/cricket.json` and `data/backtests/chess.json`. It does not open Payload and it does not write a champion model.

The published draft is the config in `src/seed/methods.ts`:

- Elo starts at 1,500 at the opening of a 12-month window, K = 24, scale 400. Career history before the window is unused.
- Glicko-2 style deviation starts at 350, tau 0.5, and one rating period is 7 days. A wide deviation pulls the forecast toward even.
- Rank-band rescoring is turned off for these forecasts. Elo and deviation are unchanged by that switch.
- The forecast for a match uses results whose event date is strictly earlier. Matches on the same date do not update one another.
- Cricket is team against team. Format weights stay Test 1, ODI 0.75, T20 0.55. Margin of victory is left unset, because runs and wickets are not the unit of a team result. There is no draw outcome, so draws, ties, and no-results are stored and then left out of the scores.
- A super-over `eliminator` is the match winner.
- Chess is White against Black, with White stored as `personId`. Time control is classical (weight 1). Davidson draw ν is the draft classical value 0.55, which puts a draw at 0.55 / 2.55 ≈ 0.216 when the two ratings are equal. The broadcast Elos are a baseline only. They are not written into the official-rating input. The model has no White-move term.

Home, for cricket only: if the event name is “tour of X” and X is one of the two teams, X is home. Otherwise a city or venue string has to match exactly one of the two teams. A ground that matches both, or neither, is neutral. The World Test Championship final at Lord’s between Australia and South Africa is neutral under that rule.

## Sample

### Cricket

| | Matches | Scoreable |
| --- | ---: | ---: |
| All stored | 2,233 | 2,177 |
| Test | 115 | 108 |
| ODI | 337 | 327 |
| T20 | 1,781 | 1,742 |
| Home side identified | 821 | 791 |
| ICC full member v full member | 603 | 579 |

Left out of the scores: 48 no-results, 7 draws, 1 tie. Scoreable home matches by format: Test 107, ODI 235, T20 449. Teams: 106. Dates: 2023-10-01 to 2026-10-14.

T20 internationals are 1,742 of the 2,177 scoreable matches (80%). Many of those are neutral qualifiers. A headline accuracy is mostly a T20-international number.

### Chess

| | Count |
| --- | ---: |
| Games, all scoreable | 2,267 |
| Players | 336 |
| Broadcasts with at least one kept game | 46 |
| Distinct PGN event names | 183 |
| Tier 4 (both Elos not both ≥ 2700) | 1,823 |
| Tier 5 (both Elos ≥ 2700) | 444 |
| Games whose event name contains “Women” | 124 |

Weaker player’s broadcast Elo: minimum 2,500, median 2,618, 90th percentile 2,740, maximum 2,805. Dates: 2023-10-12 to 2026-08-10.

Results from White’s side: 616 wins (27.2%), 1,292 draws (57.0%), 359 losses (15.8%). The largest blocks are FIDE Grand Swiss 2025 (586), the 45th Olympiad open (455), and FIDE World Cup 2025 (297). Those three are 59% of the games. This is a manageable elite broadcast sample, concentrated in a few events, and it is not a random draw of classical chess.

## Metrics

Accuracy is the share of matches where the unique highest probability was the outcome that happened. When two outcomes tie for the top probability, there is no unique pick, so accuracy counts a miss. A fair coin therefore scores accuracy 0 here. Its expected hit rate, if a side were chosen at random, is 1/2 in cricket and 1/3 in chess. Brier is the multiclass sum of squared errors (0 is perfect; a two-way coin is 0.5; a three-way coin is 2/3). Log loss is the natural log of the probability on the actual outcome, floored at 1e-15. A hard 0/1 pick that misses pays about 34.5 nats on that one row, which is why the one-hot baselines have huge log loss. The logistic rows are the probability comparison.

### Cricket, all 2,177 scoreable matches

| Model | n | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| Engine 0.2.0-draft | 2,177 | 0.598 | 0.463 | 0.655 |
| Higher pre-match site Elo (one-hot) | 2,177 | 0.576 | 0.819 | 13.991 |
| Rating-only logistic (no form blend, no deviation shrink) | 2,177 | 0.576 | 0.483 | 0.675 |
| Coin flip, uniform | 2,177 | 0.000 | 0.500 | 0.693 |
| Home rate, all matches | 2,177 | 0.213 | 0.496 | 0.689 |
| Home rate, home matches only | 791 | 0.587 | 0.488 | 0.682 |

The engine beats the rating-only logistic by 0.021 log loss and by 2.2 accuracy points, and it beats a coin on Brier and log loss. The one-hot “always pick the higher rating” hits 57.6% and then collapses on log loss because a miss is treated as probability 0.

The home-rate baseline is a walk-forward Laplace rate (one pseudo-count each for home and away) fit only on earlier dates. Neutral matches stay at 1/2, so they add no unique pick, and the all-match accuracy of 0.213 is mostly “no pick” on neutrals. On the 791 matches with a home side, that rate hits 58.7%. The engine on those same home matches hits 56.6% (table below). A home rate beats the engine where a home side exists. The engine has no home term.

### Cricket slices

Same forecasts, fewer rows.

| Slice | n | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| Both sides have 3+ earlier results | 1,943 | 0.606 | 0.462 | 0.654 |
| Test | 108 | 0.630 | 0.460 | 0.652 |
| ODI | 327 | 0.550 | 0.490 | 0.683 |
| T20 | 1,742 | 0.604 | 0.458 | 0.649 |
| Full member v full member | 579 | 0.592 | 0.470 | 0.662 |
| Home venue | 791 | 0.566 | 0.483 | 0.676 |
| Neutral or unknown venue | 1,386 | 0.615 | 0.451 | 0.642 |

ODI log loss (0.683) sits next to a coin (0.693). Test is a small sample. Neutral T20s carry the headline.

Favourite calibration (probability of the side the model likes, against whether that side won):

| Predicted bin | n | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.5–0.6 | 1,395 | 0.546 | 0.543 |
| 0.6–0.7 | 656 | 0.640 | 0.698 |
| 0.7–0.8 | 126 | 0.724 | 0.817 |

No cricket forecast put more than 0.8 on the favourite. The crowded 0.5–0.6 bin matches. The two higher bins win more often than the model says: the forecasts are a little shy once they leave a coin. Chart: `/opt/cursor/artifacts/calibration-cricket.png`.

### Chess, all 2,267 games

| Model | n | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| Engine 0.2.0-draft | 2,267 | 0.230 | 0.770 | 1.274 |
| Higher pre-match site Elo (one-hot, draw at 0) | 2,267 | 0.237 | 1.462 | 25.297 |
| Rating-only logistic, draft ν | 2,267 | 0.237 | 0.767 | 1.271 |
| Coin flip, three-way uniform | 2,267 | 0.000 | 0.667 | 1.099 |
| Higher broadcast FIDE Elo (one-hot) | 2,267 | 0.288 | 1.421 | 24.545 |
| FIDE Elo logistic, draft ν | 2,267 | 0.288 | 0.757 | 1.253 |
| Walk-forward draw rate (White / draw / Black) | 2,267 | 0.568 | 0.579 | 0.971 |

Both sides with 4+ earlier results: n = 1,446, accuracy 0.237, Brier 0.775, log loss 1.282.

The engine loses to every probability baseline that is allowed to say “draw”. A three-way coin has log loss 1.099 and an expected hit rate of 1/3 if a class is picked at random. The draw-rate baseline, which is the historical White/draw/Black share with one pseudo-count each, has log loss 0.971 and accuracy 0.568 because it picks the draw. Always picking White, with no model at all, would hit 27.2%. The engine’s unique pick hits 23.0%.

The rating-only logistic is slightly better than the full engine (log loss 1.271 against 1.274). Adding deviation shrink and the recent-form blend does not help on this sample. Broadcast FIDE Elos, still using ν = 0.55, reach 0.288 accuracy and log loss 1.253, which is better than the site rating and still worse than a coin on log loss.

Favourite calibration:

| Predicted bin | n | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.3–0.4 | 556 | 0.394 | 0.236 |
| 0.4–0.5 | 1,626 | 0.433 | 0.237 |
| 0.5–0.6 | 85 | 0.529 | 0.376 |

The favourite is the mode, and with ν = 0.55 the mode is a player win whenever the ratings are even moderately apart. That favourite happens about 24% of the time in the two large bins. The model is overconfident. Chart: `/opt/cursor/artifacts/calibration-chess.png`.

## Retune

`retuneParameters` searches the published grid only: K in {16, 24, 32}, half-life in {4, 6, 9} months, recent-weight factor in {0.8, 1, 1.25}. Twenty-seven points. Draw ν, format weights, tau, and the home term are outside the grid. The last 25% of distinct event dates are held out. The winner is the point with the lowest training log loss. The project’s own rule promotes a point only when held-out log loss improves by at least 0.01 and at least two held-out rows were scored. This run does not write a model.

### Cricket

Train: 622 dates, 2023-10-01 to 2026-01-25, 1,576 matches. Held out: 208 dates, 2026-01-26 to 2026-10-14, 601 matches.

| | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: |
| Default held out (K 24, half-life 6, recent 1) | 0.591 | 0.465 | 0.657 |
| Tuned held out (K 32, half-life 4, recent 1.25) | 0.601 | 0.460 | 0.652 |
| Tuned on the train set | 0.605 | 0.459 | 0.651 |

Held-out log-loss gain: **0.0057**. `improved` is true. `promotionAllowed` is **false**. The shorter memory and larger K help a little and miss the 0.01 bar, so the published defaults stay.

### Chess

Train: 127 dates, 2023-10-12 to 2025-09-15, 1,641 games. Held out: 42 dates, 2025-09-30 to 2026-08-10, 626 games.

| | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: |
| Default held out | 0.214 | 0.783 | 1.298 |
| Tuned held out (K 32, half-life 9, recent 0.8) | 0.211 | 0.783 | 1.297 |
| Tuned on the train set | 0.238 | 0.764 | 1.264 |

Held-out log-loss gain: **0.0004**. Accuracy on the held-out dates is slightly worse. `promotionAllowed` is **false**. Moving K, half-life, and recent weight does not repair a draw term that puts 22% on a result that occurs 57% of the time, and it does not add a White-move term.

## Caveats

- The cricket target is the match winner between two international teams. It is not a player batting or bowling model, which is what some of the draft cricket copy describes.
- Test dates are the first day. The forecast is pre-match. The result then updates every later date from that first day, including days when the Test would still have been in progress. Overlapping Tests can leak.
- Home is a string rule. A mis-named tour or a missing city becomes neutral. Tests were almost all tagged home (107 of 108 scoreable). T20s were mostly neutral (1,293 of 1,742 scoreable).
- Afghanistan’s withheld matches are a hole in the full-member table, not a sample of those matches.
- Chess colours are stored, and the baselines use them. The engine’s internal side order is alphabetical and has no first-move effect, so two equally rated players are symmetric.
- ν = 0.55 was not fit on this file. The retune grid cannot change it.
- The chess sample is broadcast-heavy: Grand Swiss, Olympiad, and World Cup dominate. Women’s events are a small slice (124 games) inside the same list. Online blitz and club chess are absent.
- Favourite calibration is the probability of the mode, not a full reliability diagram of every class. Cricket’s higher bins have 126 and 656 matches; the chess 0.5–0.6 bin has 85.
- One-hot log loss is not a useful score. Read the logistic, coin, home, and draw-rate rows.
- Same-day games share a rating. A late game in a round does not get the morning result.
- Rows have one open-data source each. They fail the public site’s second-source rule on purpose, and they are not inserted into Payload.

## Reproduce

Raw zips and PGN are cached under `data/backtests/cache/` and gitignored. The compact JSON is committed.

```bash
npm run import:backtest:cricsheet
npm run import:backtest:lichess
npm run backtest:real
```

`npm run backtest -- --dataset data/backtests/cricket.json` scores one file without opening the database. The same flag on `npm run retune` searches the grid and still does not register a champion. Omitting `--dataset` keeps the old database path.
