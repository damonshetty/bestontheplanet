# Methodology 0.3.0-draft against 0.2.0-draft

Checked on **2026-10-25**. Same files as the [0.2.0 study](real-data-2026-10.md): `data/backtests/cricket.json` and `data/backtests/chess.json`. The comparison is `data/backtests/report-0.3.json`, produced by `npm run backtest:030`. It does not open Payload and it does not edit `data/live/track.json`. The 26 locked cricket forecasts stay on **0.2.0-draft**.

The 0.2.0 cricket column below matches `report.json` on the nose, including the held-out log-loss gain 0.0057. Chess in that earlier file is 2,267 games. The live import appended three classical draws, so this comparison reruns 0.2.0 on **2,270** games. That rerun’s held-out gain is 0.00045, the same figure stored on the live chess champion.

Charts, new files so the 0.2.0 images stay put:

- `/opt/cursor/artifacts/calibration-cricket-0.2.png`
- `/opt/cursor/artifacts/calibration-cricket-0.3.png`
- `/opt/cursor/artifacts/calibration-chess-0.2.png`
- `/opt/cursor/artifacts/calibration-chess-0.3.png`

Contains information from Cricsheet (https://cricsheet.org/) which is made available under the ODC Attribution License (https://opendatacommons.org/licenses/by/1.0/). Lichess broadcasts are CC0.

## What 0.3.0-draft adds

The published demonstration stays 0.2.0-draft. The study config is a copy with three forecast flags. Detail is in [the methodology changelog](../methodology/changelog.md).

Cricket: a separate Elo track per format, shrunk toward the pooled rating with a prior of 6 matches; a home offset fit on earlier matches (0 when no home side is identified); a Davidson draw term for Tests, also fit on earlier matches. Limited-overs matches stay two-way. The seven Test draws that 0.2.0 stored and skipped are scored here, and they update later ratings.

Chess: White’s Elo offset, applied to White and not to the alphabetical side, and Davidson ν = max(0.02, ν0 + slope × (average model rating − 1500) / 400) with slope held at or above 0. Both are fit on earlier games. The cold start is White 0 and ν 0.55.

The headline walk-forward refits those parameters as dates pass. Same-day matches share one fit. The held-out pass freezes them on the training prefix, using the same last-quarter date cut as 0.2.0. A Test draw on 2026-08-23 is the only cricket date that 0.2.0 did not already have; it falls inside the held-out window and does not move the cut (train still ends 2026-01-25). The K / half-life / recent-weight grid is unchanged.

Grids: home −40 to 160 step 20; Test ν 0.05, 0.15, 0.3, 0.5, 0.8, 1.2, 1.8, 2.5; White 0, 15, 30, 45, 60, 80; ν0 0.4, 0.8, 1.2, 1.8, 2.4, 3.2; slope 0, 0.25, 0.5, 1, 1.5.

Fitted on the training prefix, and again on the full sample (same points): cricket home **+60** Elo, Test ν **0.15**; chess White **+80**, ν0 **2.4**, slope **1.5**. White and the slope are the top of their grids. At equal model ratings, ν 0.15 puts about 0.07 on a Test draw, and +60 Elo is a 0.59 two-way win probability before the draw term. The chess slope is on the site rating, which starts at 1,500, not on the broadcast FIDE rating.

## Cricket

Baselines are the 0.2.0 walk-forward on the 2,177 matches with a winner. They are the rows in the 0.2.0 study. 0.3.0’s own coin-flip row is not reused here: a Test forecast has three outcomes, so a uniform split on those matches is no longer a two-way coin.

| Model | n | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| Engine 0.2.0-draft | 2,177 | 0.598 | 0.463 | 0.655 |
| Engine 0.3.0-draft, winners only | 2,177 | 0.621 | 0.466 | 0.661 |
| Engine 0.3.0-draft, including 7 Test draws | 2,184 | 0.619 | 0.469 | 0.669 |
| Higher pre-match site Elo (one-hot) | 2,177 | 0.576 | 0.819 | 13.991 |
| Rating-only logistic | 2,177 | 0.576 | 0.483 | 0.675 |
| Coin flip, uniform | 2,177 | 0.000 | 0.500 | 0.693 |
| Home rate, all matches | 2,177 | 0.213 | 0.496 | 0.689 |
| Home rate, home matches only | 791 | 0.587 | 0.488 | 0.682 |

0.3.0 picks the winner more often (0.621 against 0.598 on the shared matches). Log loss and Brier get worse. The promotion rule uses log loss, so 0.3.0 does not replace 0.2.0 on cricket. Both versions still beat the rating-only logistic (0.675) and a coin (0.693) on log loss. The home-rate baseline on the 791 home matches (0.587 accuracy, 0.682 log loss) still beats 0.2.0’s home slice. 0.3.0’s home slice below is a different set, because the seven draws all have a home side.

### By format

| Slice | 0.2.0 n | Acc | Brier | Log loss | 0.3.0 n | Acc | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Test, winner | 108 | 0.630 | 0.460 | 0.652 | 108 | 0.648 | 0.463 | 0.694 |
| Test, including draws | — | — | — | — | 115 | 0.609 | 0.521 | 0.853 |
| ODI | 327 | 0.550 | 0.490 | 0.683 | 327 | 0.606 | 0.478 | 0.670 |
| T20 | 1,742 | 0.604 | 0.458 | 0.649 | 1,742 | 0.622 | 0.464 | 0.657 |
| Home venue | 791 | 0.566 | 0.483 | 0.676 | 798 | 0.605 | 0.482 | 0.695 |
| Neutral or unknown | 1,386 | 0.615 | 0.451 | 0.642 | 1,386 | 0.626 | 0.462 | 0.655 |

ODI is the format that improves on accuracy, Brier, and log loss. T20, which is 1,742 of the 2,177 winners, gains accuracy and gives a little log loss back. Decisive Tests pick the winner more often and spend probability on a draw that did not happen, so log loss rises. The seven draws then dominate the Test row that includes them: ν 0.15 is a small draw probability, and a draw that was given 0.07 costs about 2.7 nats.

Favourite calibration for 0.3.0, all 2,184 forecasts. The 0.5–0.6 bin is a bit shy (predicted 0.545, observed 0.594). The 0.7–0.8 bin flips the other way (0.739 predicted, 0.690 observed, n = 113). Chart: `/opt/cursor/artifacts/calibration-cricket-0.3.png`.

| Predicted bin | n | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.4–0.5 | 17 | 0.487 | 0.765 |
| 0.5–0.6 | 1,508 | 0.545 | 0.594 |
| 0.6–0.7 | 544 | 0.638 | 0.697 |
| 0.7–0.8 | 113 | 0.739 | 0.690 |
| 0.8–0.9 | 2 | 0.814 | 1.000 |

### Held-out retune

Same cut as 0.2.0: train 622 dates, 2023-10-01 to 2026-01-25; held out from 2026-01-26. 0.2.0 scores 601 held-out matches. 0.3.0 scores 603, the extra two being Test draws inside that window. Five earlier Test draws sit in the training prefix (1,581 rows in the frozen fit, against 1,576 winners).

| | n | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| 0.2.0 default (K 24, half-life 6, recent 1) | 601 | 0.591 | 0.465 | 0.657 |
| 0.2.0 tuned (K 32, half-life 4, recent 1.25) | 601 | 0.601 | 0.460 | 0.652 |
| 0.3.0 default K, home +60, Test ν 0.15 | 603 | 0.624 | 0.473 | 0.671 |
| 0.3.0 tuned (same K 32, half-life 4, recent 1.25) | 603 | 0.627 | 0.470 | 0.668 |

0.2.0’s own gain is 0.0057, under 0.01, so it stays. 0.3.0’s K-grid gain against its own default is 0.0033, also under 0.01. Against 0.2.0’s held-out default, 0.3.0 is **worse by 0.014** log loss. The live cricket champion stays 0.2.0-draft.

## Chess

Same 2,270 games and the same baselines for both versions. The baselines do not use the new ν or the White offset.

| Model | n | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| Engine 0.2.0-draft | 2,270 | 0.230 | 0.770 | 1.274 |
| Engine 0.3.0-draft | 2,270 | 0.568 | 0.577 | 0.966 |
| Higher pre-match site Elo (one-hot) | 2,270 | 0.237 | 1.462 | 25.310 |
| Rating-only logistic, draft ν 0.55 | 2,270 | 0.237 | 0.767 | 1.271 |
| Coin flip, three-way | 2,270 | 0.000 | 0.667 | 1.099 |
| Higher broadcast FIDE Elo (one-hot) | 2,270 | 0.288 | 1.421 | 24.558 |
| FIDE logistic, draft ν 0.55 | 2,270 | 0.288 | 0.757 | 1.253 |
| Walk-forward draw rate | 2,270 | 0.568 | 0.579 | 0.971 |

0.3.0’s log loss 0.966 beats the draw-rate baseline (0.971), the three-way coin (1.099), and the FIDE logistic (1.253). Accuracy 0.568 matches the draw-rate baseline, which is what happens when the mode is the draw. On the 1,446 games where both players already had 4 earlier results, 0.3.0 scores accuracy 0.585, Brier 0.565, log loss 0.948.

The non-draw games are a different cut. Once draw is the favourite, a decisive game is a miss under the unique-pick rule, so that slice’s accuracy collapses. It is not the paired comparison. The paired comparison is the full 2,270.

Favourite calibration. Almost all of the mass sits in 0.5–0.6 (predicted 0.543, observed 0.575, n = 1,948), close to the diagonal. The 0.2.0 chart on these games still has the favourite happening about a quarter of the time. Chart: `/opt/cursor/artifacts/calibration-chess-0.3.png`.

| Predicted bin | n | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.4–0.5 | 308 | 0.467 | 0.536 |
| 0.5–0.6 | 1,948 | 0.543 | 0.575 |
| 0.6–0.7 | 11 | 0.612 | 0.364 |

### Held-out retune

The three added games move the date cut relative to the 2,267-game study. Train: 129 dates, 2023-10-12 to 2025-10-27, 1,659 games. Held out: 43 dates, 2025-10-31 to 2026-10-25, 611 games. Both versions use that cut. The frozen chess fit uses those 1,659 training games (White +80, ν0 2.4, slope 1.5).

| | n | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| 0.2.0 default | 611 | 0.214 | 0.784 | 1.298 |
| 0.2.0 tuned (K 32, half-life 9, recent 0.8) | 611 | 0.211 | 0.784 | 1.297 |
| 0.3.0 default K, White +80, ν0 2.4, slope 1.5 | 611 | 0.614 | 0.548 | 0.925 |
| 0.3.0 tuned (same K 32, half-life 9, recent 0.8) | 611 | 0.614 | 0.547 | 0.924 |

0.2.0’s gain on this file is 0.00045, under 0.01. 0.3.0’s K-grid gain against its own default is 0.0012, also under 0.01. Against 0.2.0’s held-out default, 0.3.0’s log-loss gain is **0.373**, which clears the 0.01 bar on 611 games. That promotion was **not** applied. The live chess champion and any future lock stay on 0.2.0-draft until a later decision.

## What this does not change

- Snooker, darts, and Formula 1 stay on 0.2.0-draft. `METHOD_VERSION` in the seed is still that label.
- The public forecasting page describes 0.3.0 as a study version. It does not list these scores or any real names.
- Home is still the string rule from the 0.2.0 study (tour host, otherwise one matching city or ground). A wrong home label moves the +60 offset onto the wrong side.
- Test dates overlap. The forecast uses the day before the first day, and the result then updates ratings from that first day, so a Test still in progress can leak into a match that starts during it. 0.3.0 inherits that.
- The chess fit stopped at the top of the White grid and the top of the slope grid. A wider grid could move either number. ν0 2.4 was interior (the grid runs to 3.2).
- One-hot baselines still have absurd log loss. The logistic and draw-rate rows are the probability comparison.
- Favourite calibration is the mode, not a full multiclass reliability diagram.
