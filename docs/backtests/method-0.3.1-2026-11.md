# Test draws, a wider chess grid, and a longer cricket window

Checked on **2026-11-01**. Nothing here was promoted. The live champion is still **0.2.0-draft**. This run did not open Payload and did not edit `data/live/track.json`.

Figures below are rounded to 4 decimal places from `data/backtests/report-0.3.1.json`. The unrounded values are in that file.

The short-window 0.2.0 and narrow-grid 0.3.0 rows are the stored October study in `data/backtests/report-0.3.json`. They were not re-simulated today. The new runs are the three 0.3.1 cricket studies, the widened 0.3.0 chess grid, and a fresh walk-forward of cricket 0.2.0, 0.3.0 and 0.3.1-gap on `data/backtests/cricket-long.json`.

Contains information from Cricsheet (https://cricsheet.org/) which is made available under the ODC Attribution License (https://opendatacommons.org/licenses/by/1.0/). Lichess broadcasts are CC0.

## What was tried

**Cricket 0.3.1-draft** keeps the 0.3.0 format ratings and adds a separate home Elo for Tests, ODIs and T20Is. A neutral venue still adds 0. A Test draw probability starts at `p0` when the ratings are level, falls as the rating gap grows, can tilt with the year, and can mix in a shrunk ground rate. The exponent is clipped to ±2 and the probability to 0.01–0.8. Limited-overs matches stay two-way. Three studies share that formula:

- `0.3.1-level-draft`: gap slope, era slope and venue weight fixed at 0. One draw probability.
- `0.3.1-gap-draft`: gap slope is free. Era and venue stay 0.
- `0.3.1-venue-draft`: gap, era and venue weight are all free.

Parameters are fit on earlier dates only, in the same walk-forward as 0.3.0. Held-out dates use the fit frozen on the training prefix. The K / half-life / recent-weight grid was **not** searched again. Held-out scores use the published K 24, half-life 6 months and recent-weight 1.

**Chess 0.3.0** White grid is now 0, 15, 30, 45, 60, 80, 100, 120, 160, 200. Slope grid is now 0, 0.25, 0.5, 1, 1.5, 2, 3, 4, 6. ν0 is unchanged. The October fit had stopped at White 80 and slope 1.5.

## Short cricket window

Same file as the October study: `data/backtests/cricket.json`, checked 2026-10-25. Match dates 2023-10-01 to 2026-10-14. The file stores 2,233 matches, 2,177 with a winner, 7 Test draws and 1 ODI tie. The tie is not scored. The walk-forward that includes draws scores **2,184** matches.

Train: **622** dates, 2023-10-01 to 2026-01-25. Held out: **209** dates, 2026-01-26 to 2026-10-14. 0.2.0 scores **601** held-out matches. 0.3.0 and 0.3.1 score **603**. The extra two are Test draws. The frozen fit uses **1,581** earlier rows.

### Held-out log loss

| Model | n | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| 0.2.0-draft, published K | 601 | 0.5907 | 0.4653 | 0.6574 |
| 0.3.0-draft, home +60, Test ν 0.15 | 603 | 0.6235 | 0.4729 | 0.6712 |
| 0.3.1 level, gap and venue (same frozen fit) | 603 | 0.6186 | 0.4746 | 0.6735 |

0.3.0 is worse than 0.2.0 by **0.0139** log loss. That is the October gap of 0.014. 0.3.1 is worse than 0.2.0 by **0.0161** and worse than 0.3.0 by **0.0022**.

The three 0.3.1 studies land on the same held-out number because the training-prefix fit is the same for all three: Test home **+40**, ODI home **+100**, T20 home **+40**, draw probability **0.05**, gap slope **0**, era slope **0**, venue weight **0**. The gap and venue terms did not earn a non-zero value on that prefix, so they cannot change the held-out score.

### Full walk-forward

Baselines are the October 0.2.0 rows on the 2,177 winners. A 0.3.1 Test forecast has three outcomes, so its own coin-flip row is not the two-way coin and is not used here.

| Model | n | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| 0.2.0-draft | 2,177 | 0.5976 | 0.4626 | 0.6545 |
| 0.3.0-draft, winners only | 2,177 | 0.6206 | 0.4662 | 0.6608 |
| 0.3.0-draft, including 7 Test draws | 2,184 | 0.6186 | 0.4693 | 0.6693 |
| 0.3.1-level, winners only | 2,177 | 0.6178 | 0.4675 | 0.6628 |
| 0.3.1-level, including 7 Test draws | 2,184 | 0.6158 | 0.4704 | 0.6702 |
| Higher pre-match site Elo (one-hot) | 2,177 | 0.5756 | 0.8192 | 13.9910 |
| Rating-only logistic | 2,177 | 0.5756 | 0.4825 | 0.6753 |
| Coin flip, two-way | 2,177 | 0.0000 | 0.5000 | 0.6931 |
| Home rate, all matches | 2,177 | 0.2131 | 0.4955 | 0.6890 |
| Home rate, home matches only | 791 | 0.5866 | 0.4877 | 0.6816 |

On the winner rows, 0.3.1-level log loss 0.6628 still beats the rating-only logistic (0.6753) and the two-way coin (0.6931), and it loses to 0.2.0 (0.6545). Including the 7 draws, log loss is 0.6702.

The gap study’s walk-forward log loss is 0.6705 and the venue study’s is 0.6709. Both finish the sample at the same home offsets as level (Test +40, ODI +80, T20 +60) and a flat draw probability of 0.07. The venue study’s full-sample fit also picks era slope 0.25 and p0 0.05, which is why its walk-forward is a little worse. None of that changes the held-out fit above.

Mean predicted Test draw probability against 7 draws in 115 Tests (observed 0.0609):

| Study | Mean predicted | Observed |
| --- | ---: | ---: |
| 0.3.1-level | 0.0518 | 0.0609 |
| 0.3.1-gap | 0.0411 | 0.0609 |
| 0.3.1-venue | 0.0376 | 0.0609 |

The draw probability is still too small. A draw given 0.05 costs about 3.0 nats. Raising it on every Test loses more on the winners than it saves on the 7 draws, which is why the fit stays at 0.05.

### By format, 0.3.1-level against the stored 0.2.0 and 0.3.0

| Slice | 0.2 n | Log loss | 0.3 n | Log loss | 0.3.1 n | Log loss |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Test, winner | 108 | 0.6517 | 108 | 0.6935 | 108 | 0.7156 |
| Test, including draws | — | — | 115 | 0.8527 | 115 | 0.8544 |
| ODI | 327 | 0.6832 | 327 | 0.6704 | 327 | 0.6762 |
| T20 | 1,742 | 0.6493 | 1,742 | 0.6570 | 1,742 | 0.6570 |
| Home venue | 791 | 0.6759 | 798 | 0.6948 | 798 | 0.6973 |
| Neutral or unknown | 1,386 | 0.6423 | 1,386 | 0.6547 | 1,386 | 0.6547 |

Accuracy and Brier for 0.3.1-level: Test winners 0.6111 and 0.4728; Tests with draws 0.5739 and 0.5280; ODI 0.5994 and 0.4826; T20 0.6217 and 0.4643; home 0.5977 and 0.4847; neutral 0.6263 and 0.4621.

Separate home offsets did move. On the full sample they are Test +40, ODI +80, T20 +60, against 0.3.0’s single +60. That did not repair Test log loss.

## Chess, widened grid

Same 2,270 games, 2023-10-12 to 2026-10-25. Train: **129** dates, 2023-10-12 to 2025-10-27, **1,659** games in the frozen fit. Held out: **43** dates, 2025-10-31 to 2026-10-25, **611** games. Same cut as the October comparison.

| | n | Accuracy | Brier | Log loss | White | ν0 | Slope |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 0.3.0 narrow grid, held out (October file) | 611 | 0.6137 | 0.5478 | 0.9253 | 80 | 2.4 | 1.5 |
| 0.3.0 wide grid, held out | 611 | 0.6137 | 0.5502 | 0.9273 | 120 | 2.4 | 1.5 |
| 0.2.0 held out (October file) | 611 | 0.2144 | 0.7836 | 1.2978 | — | — | — |

Held-out log loss did **not** improve. It got worse by **0.0020**. Accuracy on the 611 games is unchanged at 0.6137. White moved from the old ceiling of 80 to **120**, which is inside the new grid (the top is 200). The held-out slope stayed at **1.5**, which is no longer the top (the top is 6). ν0 stayed at 2.4.

The full-sample walk-forward, which keeps refitting, ends at White **120**, ν0 **2.4**, slope **3**. Slope 3 is inside the new grid. That pass scores accuracy 0.5665, Brier 0.5773, log loss 0.9665, against the narrow-grid full pass of 0.5678, 0.5766 and 0.9662. Also slightly worse.

On the 1,446 games where both players already had 4 earlier results, the wide grid scores accuracy 0.5837, Brier 0.5648, log loss 0.9467.

Baselines on all 2,270 games, from this wide-grid run: draw-rate log loss 0.9705, three-way coin 1.0986, FIDE logistic 1.2533, rating-only logistic 1.2710. The wide-grid engine at 0.9665 still beats those. It does not beat the narrow-grid engine.

The 27-point K grid was not re-run. In October that grid gained 0.0012 on the narrow fit, which is smaller than the 0.0020 loss from widening.

## Longer cricket window

`data/backtests/cricket-long.json`, checked 2026-11-01. Import bounds 2000-01-01 through 2026-10-25. The kept matches run from **2001-12-19** to **2026-10-25**. No row has a date in 2000. **7,150** stored matches, **6,771** with a winner, **897** Tests of which **169** are draws.

This is a walk-forward only. There is no new held-out cut and no K-grid search. 0.2.0 scores the 6,771 winners. 0.3.0 and 0.3.1-gap score **6,940** rows (those winners plus the 169 draws). The era/venue study was **not** run on this file.

| Model | n | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| 0.2.0-draft | 6,771 | 0.6104 | 0.4601 | 0.6518 |
| 0.3.0-draft, winners only | 6,771 | 0.6218 | 0.4699 | 0.6802 |
| 0.3.0-draft, including draws | 6,940 | 0.6066 | 0.4802 | 0.6992 |
| 0.3.1-gap, winners only | 6,771 | 0.6216 | 0.4691 | 0.6797 |
| 0.3.1-gap, including draws | 6,940 | 0.6068 | 0.4802 | 0.6995 |

On this window the single Test ν in 0.3.0 fits at **0.5**, with home **+60**. Mean predicted draw probability is **0.2304** against 169/897 = **0.1884** observed. The gap study fits Test home **+100**, ODI **+60**, T20 **+40**, p0 **0.22**, gap slope **0.8**. Mean predicted draw probability is **0.2253**. The gap term turns on once the history is long, and the headline log loss stays within 0.0003 of 0.3.0. Both are well behind 0.2.0, because the draws are in the 0.3 score and not in the 0.2 score.

Stored Test draw rates, not model scores: 15/41 in 2009 (0.366), 12/39 in 2011 (0.308), 2/50 in 2024 (0.040), 3/40 in 2025 (0.075), 2/21 in 2026 (0.095). A single draw parameter is averaging eras that do not look alike.

### Year by year

Log loss, Brier and accuracy, rounded to 4 decimal places. 2001 is one Test draw, so 0.2.0 has no 2001 row. 2002 is 5 matches. Years with a few dozen matches move around. From 2018 on, with n above 200, 0.2.0 log loss sits between 0.6398 and 0.6838.

#### 0.2.0-draft, winners only

| Year | n | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| 2002 | 5 | 0.2000 | 0.5928 | 0.7874 |
| 2003 | 129 | 0.6202 | 0.4415 | 0.6310 |
| 2004 | 88 | 0.7159 | 0.3842 | 0.5691 |
| 2005 | 83 | 0.6988 | 0.4093 | 0.5984 |
| 2006 | 151 | 0.6424 | 0.4504 | 0.6415 |
| 2007 | 200 | 0.6750 | 0.4449 | 0.6369 |
| 2008 | 139 | 0.6835 | 0.3935 | 0.5772 |
| 2009 | 184 | 0.5380 | 0.4917 | 0.6850 |
| 2010 | 190 | 0.6105 | 0.4424 | 0.6325 |
| 2011 | 179 | 0.6034 | 0.4514 | 0.6423 |
| 2012 | 179 | 0.5419 | 0.4879 | 0.6804 |
| 2013 | 187 | 0.5668 | 0.4832 | 0.6759 |
| 2014 | 191 | 0.6126 | 0.4677 | 0.6604 |
| 2015 | 202 | 0.6733 | 0.4394 | 0.6306 |
| 2016 | 198 | 0.6263 | 0.4747 | 0.6680 |
| 2017 | 194 | 0.6598 | 0.4381 | 0.6295 |
| 2018 | 213 | 0.5915 | 0.4606 | 0.6522 |
| 2019 | 356 | 0.6067 | 0.4677 | 0.6602 |
| 2020 | 131 | 0.5649 | 0.4902 | 0.6838 |
| 2021 | 379 | 0.6042 | 0.4688 | 0.6615 |
| 2022 | 606 | 0.6188 | 0.4615 | 0.6537 |
| 2023 | 556 | 0.5917 | 0.4674 | 0.6594 |
| 2024 | 735 | 0.5878 | 0.4707 | 0.6630 |
| 2025 | 652 | 0.6350 | 0.4484 | 0.6398 |
| 2026 | 644 | 0.5870 | 0.4679 | 0.6600 |

#### 0.3.0-draft, including Test draws

| Year | n | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| 2001 | 1 | 0.0000 | 0.9600 | 1.6094 |
| 2002 | 5 | 0.2000 | 0.7791 | 1.1324 |
| 2003 | 133 | 0.6466 | 0.4685 | 0.6935 |
| 2004 | 92 | 0.7174 | 0.4354 | 0.6693 |
| 2005 | 87 | 0.6207 | 0.4636 | 0.7035 |
| 2006 | 160 | 0.5625 | 0.4975 | 0.7429 |
| 2007 | 209 | 0.6220 | 0.4774 | 0.7042 |
| 2008 | 148 | 0.6486 | 0.4464 | 0.6937 |
| 2009 | 199 | 0.5126 | 0.5315 | 0.7737 |
| 2010 | 201 | 0.5821 | 0.4944 | 0.7319 |
| 2011 | 191 | 0.6126 | 0.4834 | 0.7225 |
| 2012 | 189 | 0.5238 | 0.5225 | 0.7634 |
| 2013 | 198 | 0.5758 | 0.5166 | 0.7537 |
| 2014 | 199 | 0.5980 | 0.5083 | 0.7477 |
| 2015 | 211 | 0.6540 | 0.4638 | 0.6984 |
| 2016 | 205 | 0.5561 | 0.5021 | 0.7429 |
| 2017 | 201 | 0.6318 | 0.4656 | 0.7029 |
| 2018 | 218 | 0.6147 | 0.4836 | 0.7162 |
| 2019 | 360 | 0.6194 | 0.4713 | 0.6820 |
| 2020 | 134 | 0.5970 | 0.4886 | 0.7131 |
| 2021 | 386 | 0.6036 | 0.4825 | 0.6979 |
| 2022 | 613 | 0.5938 | 0.4776 | 0.6843 |
| 2023 | 562 | 0.6068 | 0.4734 | 0.6780 |
| 2024 | 737 | 0.5862 | 0.4773 | 0.6819 |
| 2025 | 655 | 0.6595 | 0.4617 | 0.6644 |
| 2026 | 646 | 0.6207 | 0.4738 | 0.6724 |

0.3.0 log loss is higher than 0.2.0 in every overlapping year. The gap is wider in high-draw years (2009: 0.7737 against 0.6850) and narrower recently (2026: 0.6724 against 0.6600). Winner-only year rows for 0.3.0 and both gap tables are in `report-0.3.1.json` under `long.cricket`. On winners, 0.3.0’s 2024–2026 log loss is 0.6793, 0.6598 and 0.6694, against 0.2.0’s 0.6630, 0.6398 and 0.6600.

## Chess longer window

Not scored in this write-up when the cricket section was frozen. See the note at the end of this file if a later paragraph was added. The import itself finished. Search from 2015-01-01, 402 broadcasts, **6,848** kept games before a merge, earliest game **2017-12-01**, latest **2026-08-10**. No kept game is from 2015 or 2016. Five round fetches returned HTTP 429. Fifteen games that are in the October file and missing here were copied in, making **6,863** games in `data/backtests/chess-long.json`. The walk-forward of 0.2.0 and 0.3.0 on that file was started and had not been written up when this section was drafted.

## What this does not change

- Snooker, darts and Formula 1 stay on 0.2.0-draft. `METHOD_VERSION` is unchanged.
- No model was promoted. 0.3.1 loses held-out log loss. The wider chess grid loses 0.0020.
- The K / half-life / recent-weight grid was not searched for 0.3.1 or the wide chess grid.
- The era/venue cricket study was not fit on the 2001–2026 file.
- Re-running `npm run backtest:030` now uses the wider chess grid. The October chess numbers are the narrow grid.
