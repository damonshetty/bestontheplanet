# Offline accuracy research, December 2026

For demonstration only, not betting advice. 18+ if you gamble. [BeGambleAware](https://www.begambleaware.org/).

This note is research. It does not change the live champions, does not rewrite locked probabilities, and does not deploy. Unrounded figures are in `data/research/accuracy-2026-12.json`. Rebuild with `npm run research:accuracy`. Ratings and features for a match use results from earlier dates only. Same-day results stay out.

The live cricket champion remains `cricket-0.2.0-draft`. The live chess champion remains `chess-0.3.0-draft`. Promotion stays manual.

Contains information from Cricsheet (https://cricsheet.org/) which is made available under the ODC Attribution License (https://opendatacommons.org/licenses/by/1.0/). Lichess broadcasts are CC0.

## What the repo currently shows

### Cricket live scorecard

Checked against `data/live/track.json` updated 2026-12-31T05:20:53.071Z.

| Slice | n | Favourite won | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| December 2026 locked forecasts, scored | 38 of 46 | 21/38 (0.553) | 0.513 | 0.706 |
| October–November 2026 locked forecasts, scored | 17 of 26 | 10/17 (0.588) | 0.470 | 0.663 |
| Coin flip | 38 | 0 | 0.500 | 0.693 |

The December figures match the reported scorecard. December log loss is worse than a coin flip. All 46 December forecasts were locked at `2026-11-30T23:59:50.000Z`. Eight remain unscored: two South Africa–Bangladesh T20Is, two Australia–New Zealand Tests, three India–Sri Lanka T20Is, and the second South Africa–England Test. No result was invented.

A walk-forward replay of the same champion on those 38 results, updating ratings after each earlier December date, scores log loss 0.697 and Brier 0.505. Frozen 30 November ratings cost about 0.009 log loss on this slice. The walk-forward replay is still worse than a coin.

The reported comparison with bookmaker odds on 20 December matches cannot be re-verified from repo data. The committed market benchmark and the public closing-price CSV used by that study both end on 2026-10-27. Odds were not used as a model input and are not written to the public site.

### Chess 14–20 December

`data/backtests/chess.json` currently holds **30** classical games from 14 to 20 December 2026, not 24. Of those, 23 were draws and 7 were decisive. The reported 24-game slice (79% accuracy, 0/5 decisive, draw-rate log loss 0.762 against champion 0.775) is not in the current file.

On the 30 games now in the file, the champion, Glicko-2 and the random forest each pick Draw on every game. Accuracy is 23/30 (0.767). Decisive games picked: 0/7. Walk-forward draw-rate log loss is 0.808, champion 0.823. The draw-rate baseline beats the champion on this small slice.

On the full held-out set the ranking reverses: champion log loss 0.9302, draw-rate 0.9327, n=753. The paired interval for that champion gain includes 0.

## Cricket diagnosis

Held-out champion scores below are walk-forward on 753 decisive matches from 2026-01-04 to 2026-12-21. Training for challengers is 6,127 matches through 2025-12-31. The champion itself is the published 12-month Elo, K 24, half-life 6 months.

### Calibration

December live, n=38. Favourite reliability:

| Bin | n | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.5–0.6 | 14 | 0.551 | 0.643 |
| 0.6–0.7 | 20 | 0.639 | 0.450 |
| 0.7–0.8 | 4 | 0.728 | 0.750 |

ECE is 0.136. Cox calibration of P(side A wins) on the logit of the locked probability has intercept 0.098 and slope 0.307. Slope below 1 is overconfidence. The 0.6–0.7 bin is the failure: the favourite won 9 of 20.

The same champion on the full 2026 held-out set is not overconfident. Slope is 1.345, intercept −0.010, ECE 0.019. Favourite bins sit close to or below the observed hit rate (0.6–0.7: predicted 0.641, observed 0.669, n=248). December’s live miss is a small, ODI-heavy, associate-heavy slice, not the year-long calibration of the champion.

### Format, membership, home

December live scored matches are 34 ODIs, 2 T20Is and 2 Tests. ODI log loss is 0.710. The 10 full-member matches, which are also the 10 matches with a named home side, score log loss 0.609 and 7/10. The 28 associate-v-associate matches, all without a named home side, score log loss 0.741 and 14/28, worse than a coin.

Held-out 2026, champion:

| Slice | n | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| T20I | 577 | 0.607 | 0.458 | 0.650 |
| ODI | 150 | 0.540 | 0.497 | 0.690 |
| Test, decisive | 26 | 0.577 | 0.461 | 0.653 |
| Associate v associate | 535 | 0.621 | 0.456 | 0.647 |
| Full member v associate | 38 | 0.421 | 0.504 | 0.697 |
| Full member v full member | 180 | 0.544 | 0.488 | 0.681 |
| Home side named | 255 | 0.545 | 0.482 | 0.675 |
| Neutral or unknown | 498 | 0.616 | 0.458 | 0.649 |

ODI and full-member-v-associate matches are the weak held-out slices. Associate-v-associate matches are not weak on the year-long sample. December’s associate problem is concentrated in a few ODI series, not a general associate failure.

The champion has no home term. On held-out matches with a named home side, log loss is worse than on neutral matches. Round 2 adds a home offset.

### Form, activity, window, K

When the champion favourite’s 90-day win rate is at least 0.05 below the opponent’s, and both sides have at least 3 matches, n=66, accuracy falls to 0.348 and log loss to 0.715. The 12-month rating is slow to follow a short form reversal.

When either side has fewer than 3 matches in the previous 90 days, n=303, log loss is 0.672 against 0.649 when both sides are active. Sparse recent cricket is a mild penalty, not the main December failure.

K and window, walk-forward on the same 753 held-out matches, `data/backtests/cricket.json` history:

| Setting | Log loss | Brier | Accuracy |
| --- | ---: | ---: | ---: |
| Champion K 24, window 12, half-life 6 | 0.6579 | 0.4659 | 0.592 |
| K 16 | 0.6581 | 0.4660 | 0.594 |
| K 32 | 0.6578 | 0.4658 | 0.591 |
| Window 18 months | 0.6545 | 0.4627 | 0.608 |
| Half-life 4 months | 0.6549 | 0.4631 | 0.600 |

K barely moves the score. A longer window or a shorter half-life gains about 0.003, under the 0.01 bar.

### Toss

Cricsheet source files contain the toss. `cricket.json` does not. December forecasts were locked on 30 November, and live locks use 00:00 UTC on the match date, before the toss. Toss is unusable as a pre-lock feature.

### Ten most confidently wrong December matches

All ten were locked on 30 November. Nine are associate ODIs. The exception is India v Sri Lanka, 1st ODI, where the home favourite lost.

| Date | Match | Favourite | p | Winner | Log loss | What went wrong |
| --- | --- | --- | ---: | --- | ---: | --- |
| 2026-12-21 | Canada vs Uganda, 28th ODI | Uganda | 0.729 | Canada | 1.305 | Highest December favourite; associate ODI; rating frozen on 30 Nov |
| 2026-12-13 | India vs Sri Lanka, 1st ODI | India | 0.679 | Sri Lanka | 1.136 | Home favourite lost; full-member ODI |
| 2026-12-14 | Jersey vs Namibia, 18th ODI | Jersey | 0.675 | Namibia | 1.125 | Associate ODI; Jersey overrated on the frozen rating |
| 2026-12-05 | Jersey vs UAE, 3rd ODI | Jersey | 0.672 | UAE | 1.114 | Associate ODI; same Jersey rating miss |
| 2026-12-15 | Italy vs Uganda, 19th ODI | Uganda | 0.653 | Italy | 1.058 | Associate ODI |
| 2026-12-07 | Canada vs UAE, 8th ODI | UAE | 0.631 | Canada | 0.997 | Associate ODI |
| 2026-12-12 | Canada vs Namibia, 14th ODI | Namibia | 0.628 | Canada | 0.990 | Associate ODI |
| 2026-12-04 | Namibia vs Uganda, 2nd ODI | Uganda | 0.625 | Namibia | 0.980 | Associate ODI |
| 2026-12-04 | Nepal vs Italy, 1st ODI | Nepal | 0.622 | Italy | 0.973 | Associate ODI |
| 2026-12-18 | Uganda vs UAE, 24th ODI | Uganda | 0.620 | UAE | 0.969 | Associate ODI |

Canada beat the favourite three times in this list. Jersey was the favourite twice and lost both. Those series moved after the 30 November lock.

## Chess diagnosis

Held-out games: 753 classical games from 2025-11-01 to 2026-12-29. Training: 1,643 games through 2025-10-27. The file contains classical games only. Rapid, blitz and other time controls are not in the data, so event type cannot be tested. Round numbers can be parsed from 192 of 753 held-out event names.

The champion picks Draw on all 753 held-out games. Accuracy equals the draw rate, 0.611. Of 293 decisive held-out games, the champion favourite is Draw on all 293. Mean absolute rating gap is 0.105 on decisive games and 0.098 on draws: the site rating gap barely separates the two. White won 181, Black 112, draw 460.

Glicko-2 picks Draw on 748 of 753 held-out games and on all 30 games from 14–20 December. It still misses every decisive game in that December slice. Its held-out gain is calibration and sharper winner probabilities, not a new ability to name decisive games.

Draw calibration of the champion, treating draw as the positive class: intercept 0.317, slope 0.821. The champion’s draw probability is a little high on average and not steep enough in the logit.

Live chess locks are a different sample: 5 scored games, 2 draws, champion log loss 1.314. Two of the three decisive games were World Championship games. That sample is too small to retune on.

## Iteration rounds

Keep rule: held-out log loss lower than the champion by at least 0.01, paired bootstrap 95% interval of champion minus candidate entirely above 0, and log loss below the sport’s baseline. Bootstrap: 2,000 paired resamples, seed 20261231. Baseline is a coin flip for cricket and the walk-forward draw rate for chess.

### Cricket

Champion held-out: n=753, log loss 0.6579, Brier 0.4659. Coin: 0.6931, 0.5000.

| Round | Change | n | Candidate LL / Brier | vs champion LL | vs coin LL | Decision |
| --- | --- | ---: | --- | --- | --- | --- |
| 1 | Temperature T=0.797, fit through 2025-12-31 | 753 | 0.6558 / 0.4642 | 0.0021, interval −0.0014 to 0.0055 | beats coin | Drop. Gain under 0.01 and interval includes 0. Training wanted sharper probabilities; December live wanted the opposite. |
| 2 | Home Elo +60, fit on training only | 753 | 0.6536 / 0.4619 | 0.0043, interval −0.0022 to 0.0110 | beats coin | Drop. Same reason. |
| 3 | Shrink associate matches toward 0.5 | 753 | 0.6579 / 0.4659 | 0.0000 | beats coin | Drop. Training chose shrink 0. |
| 4 | Separate walk-forward Elo per format, K 24 | 753 | 0.6304 / 0.4416 | 0.0275, interval 0.0099 to 0.0437 | beats coin | Keep as a research candidate. |
| 5 | Existing Glicko-2 challenger, home fit on training | 753 | 0.5689 / 0.3917 | 0.0890, interval 0.0676 to 0.1118 | beats coin | Keep. Strongest cricket result. |

Existing held-out challengers, same 753 matches: logistic 0.6508, ordered logit 0.6515, GBT 0.6564, forest 0.6576, neural net 0.6621. None of those beats the champion by 0.01 with an interval above 0.

Glicko-2 on the 38 December live results, scored after the fact and never locked, is log loss 0.696 and Brier 0.505. That is only a small improvement on the frozen champion’s 0.706, and accuracy is 0.500. The year-long held-out win does not automatically repair the December associate ODI slice.

### Chess

Champion held-out: n=753, log loss 0.9302, Brier 0.5520. Draw-rate baseline: 0.9327, 0.5511. Three-way coin: 1.0986, 0.6667.

| Round | Change | n | Candidate LL / Brier | vs champion LL | vs draw-rate LL | Decision |
| --- | --- | ---: | --- | --- | --- | --- |
| 1 | Existing Glicko-2 challenger | 753 | 0.9156 / 0.5457 | 0.0146, interval 0.0047 to 0.0243 | beats draw-rate | Keep. Only existing model that clears the bar. |
| 2 | Existing random forest | 753 | 0.9307 / 0.5522 | −0.0005, interval −0.0101 to 0.0090 | beats draw-rate | Drop. Does not beat the champion. |
| 3 | P(draw) from \|gap\|, then White/Black from signed gap | 753 | 0.9283 / 0.5499 | 0.0019, interval −0.0022 to 0.0061 | beats draw-rate | Drop. Not robust. |
| 4 | Multinomial logit on gap plus earlier pair draw rate | 753 | 0.9265 / 0.5485 | 0.0037, interval −0.0024 to 0.0096 | beats draw-rate | Drop. Not robust. |

On 14–20 December, n=30, the forest has the lowest log loss (0.790) and the draw-rate baseline (0.808) beats the champion (0.823) and Glicko-2 (0.830). That slice is too small, and every listed model still picks Draw on all 30 games. It is not the promotion sample.

## Recommendation

Research recommendation only. Do not switch the live champion in this change.

**Cricket.** Prefer Glicko-2 over `cricket-0.2.0-draft` if a later manual review agrees. Expected held-out log-loss gain 0.089 (interval 0.068 to 0.112) and Brier gain 0.074 on 753 matches. Caveats: Glicko-2 uses career ratings from 2002, while the champion is a 12-month window; home advantage is one training-fit offset; December 2026 live matches barely move; locked forecasts stay as they are. Format-specific Elo is a weaker kept candidate (gain 0.028).

**Chess.** Prefer Glicko-2 over `chess-0.3.0-draft` only as a research recommendation. Expected held-out log-loss gain 0.015 (interval 0.005 to 0.024) on 753 games. It beats the draw-rate baseline. Caveats: it still picks Draw on almost every game, including all 30 games from 14–20 December; it does not solve decisive-game identification; random forest does not beat the champion on the full held-out set. A switch needs Damon’s sign-off and must not rewrite a locked forecast.

No change in this pull request alters `CORE_INDEXABLE_PATHS`, the public disclaimer, or `data/live/track.json`.

## Reproduce

```bash
npm run research:accuracy
```

The command writes `data/research/accuracy-2026-12.json`. Walk caches under `data/research/cache/` are local and gitignored.
