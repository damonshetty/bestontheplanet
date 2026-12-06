# Calibration challengers

For demonstration only, not betting advice. 18+ if you gamble. BeGambleAware: https://www.begambleaware.org/

Probabilities only. This note does not offer a selection, a price, or a link to a gambling company.

Generated 2026-12-06T20:31:29.157Z by `npm run backtest:calibration` at commit `1d845070e81ee7af01ade34864576b9617271c14` on Node v22.23.5.
Every figure below is the unrounded JSON number. The file is `data/backtests/report-calibration.json`.
Nothing in this run was promoted. A promotion needs the 0.01 log-loss margin and a sign-off from Damon. The sign-off was not given.

## Protocol

- Window: expanding.
- Information set: Scored matches whose calendar date is strictly earlier than the match being predicted. Matches on the same date do not train each other.
- Warm-up: at least 200 earlier scored matches, and at least 20 of each outcome class.
- Refit: Once per distinct match date, and only when the training prefix meets the warm-up. Every match on that date shares the fit.
- Platt: logistic regression on the logit, Newton from the identity map, parameters kept inside ±30. Logit inputs are clipped to [0.000001, 0.999999].
- Isotonic: pool-adjacent-violators, linear interpolation, clipped outside the training knots.
- Temperature: one positive temperature on the log-probabilities, kept in [0.05, 20].
- Applied probabilities are clipped to [1e-15, 0.999999999999999] before a complement or a renormalisation, matching the log-loss floor.
- ECE: Highest outcome probability (the favourite). Bins are calibrationBuckets: 10 equal-width bins on [0, 1], the last bin includes 1. ECE is the count-weighted mean absolute gap between mean predicted and observed. Empty bins add nothing.
- Bootstrap: 2000 paired resamples, seed 20261206. Hyndman-Fan type 7 percentile, 2.5% and 97.5%, paired by match. The margin uses the point estimate, not the interval.
- Margin: log loss lower by at least 0.01 on at least 2 matches, using promotionAllowed in src/lib/predictions/tune.ts. A gain within 1e-9 is not an improvement.

## cricket

Champion `cricket-0.2.0-draft`, version 0.2.0-draft, 2 outcomes. Outcome 0 is side A, the alphabetically earlier team id in the champion vector. It is not the home side. Outcome 1 is the other team. This champion has no draw.

Binary. Platt scaling is one logistic regression of the 0/1 outcome on the logit of outcome 0, and the other outcome is the complement. Isotonic regression is the pool-adjacent-violators map of that same probability, with linear interpolation between knots. Temperature scaling divides both log-probabilities by one temperature and renormalises. Outcome 0 is the first entry in the champion vector.

Full walk-forward, before the warm-up is dropped: n=2242, log loss 0.6543012804058854, Brier 0.4623510935242243, accuracy 0.5990187332738626.
Comparison with `data/backtests/report.json` at `cricket.engine`: equal false. Stored n=2177, log loss 0.6545176191043033, Brier 0.4625781780119415, accuracy 0.5976113918236104. report.json was checked on 2026-10-25 and scored 2177 matches through 2026-10-14 (2233 records). data/backtests/cricket.json was checked on 2026-12-01 and now holds 2302 records. This run scores the current file. The October match list is not reconstructed.

Shared evaluation: 2024-02-04 to 2026-11-24. Warm-up left out 200 matches. The first scored match had 200 earlier matches. Refits: 767. Class counts in the evaluation: 1093, 949.

| Method | n | Log loss | Brier | Accuracy | ECE | Log-loss gain | Meets 0.01 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| champion | 2042 | 0.6535751097170736 | 0.4616192780724001 | 0.6033300685602351 | 0.03079555607434096 |  |  |
| platt | 2042 | 0.6511938310283131 | 0.4596300020418553 | 0.6072477962781586 | 0.01623344680619254 | 0.0023812786887604798 | false |
| isotonic | 2042 | 0.7477807894630325 | 0.4626423985018984 | 0.6008814887365328 | 0.008574421974351024 | -0.09420567974595895 | false |
| temperature | 2042 | 0.6506106497389444 | 0.4591738065577458 | 0.6033300685602351 | 0.0232825130966092 | 0.002964459978129108 | false |

Paired bootstrap of the log-loss gain (champion minus challenger). A positive gain means the challenger had the lower loss.

| Method | Gain | 2.5% | 97.5% | Replicates | Seed |
| --- | ---: | ---: | ---: | ---: | ---: |
| platt | 0.0023812786887604798 | -0.0004620337419665915 | 0.005137215769430803 | 2000 | 20261206 |
| isotonic | -0.09420567974595895 | -0.17795915542633867 | -0.026582781985151575 | 2000 | 20261206 |
| temperature | 0.002964459978129108 | 0.0005026123478515637 | 0.0053731635542128425 | 2000 | 20261206 |

Reliability bins are 10 equal-width bins of the favourite probability. Empty bins are omitted here and are stored as count 0 in the JSON.

### cricket champion

| Bin | Count | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.5–0.6 | 1311 | 0.5462347693443544 | 0.5392829900839055 |
| 0.6–0.7 | 622 | 0.6398375135516643 | 0.7122186495176849 |
| 0.7–0.8 | 109 | 0.7270671897019192 | 0.8073394495412844 |

### cricket platt

| Bin | Count | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.5–0.6 | 1078 | 0.5469743084977645 | 0.5315398886827458 |
| 0.6–0.7 | 658 | 0.6431545161540908 | 0.662613981762918 |
| 0.7–0.8 | 277 | 0.734780628344883 | 0.7436823104693141 |
| 0.8–0.9 | 29 | 0.8193000172903682 | 0.8620689655172413 |

### cricket isotonic

| Bin | Count | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.5–0.6 | 1280 | 0.5461085612068963 | 0.54453125 |
| 0.6–0.7 | 230 | 0.6344147219815337 | 0.6304347826086957 |
| 0.7–0.8 | 447 | 0.744649218082175 | 0.7494407158836689 |
| 0.8–0.9 | 58 | 0.8183446668957169 | 0.7068965517241379 |
| 0.9–1.0 | 27 | 0.9988457434750154 | 0.7777777777777778 |

### cricket temperature

| Bin | Count | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.5–0.6 | 1093 | 0.5475268502618643 | 0.526075022872827 |
| 0.6–0.7 | 670 | 0.6437354066763652 | 0.6701492537313433 |
| 0.7–0.8 | 252 | 0.7358407699294143 | 0.7579365079365079 |
| 0.8–0.9 | 27 | 0.8210873739838767 | 0.8518518518518519 |

No challenger meets the 0.01 margin. The champion stays.

## chess

Champion `chess-0.3.0-draft`, version 0.3.0-draft, 3 outcomes. Outcome 0 is side A, the alphabetically earlier player. Outcome 1 is the draw. Outcome 2 is side B. Outcome 0 is not White.

More than two outcomes. Temperature scaling divides every class log-probability by one temperature and renormalises. Platt scaling and isotonic regression are one-versus-rest: each class is fit from its own probability against whether that class happened, then the class probabilities are clipped and divided so they sum to 1.

Full walk-forward, before the warm-up is dropped: n=2270, log loss 0.9662306505410933, Brier 0.5772854896656332, accuracy 0.5665198237885463.
Comparison with `data/backtests/report-0.3.1-chess-dates-2026-12-01.json` at `allGames.engine`: equal true. Stored n=2270, log loss 0.9662306505410933, Brier 0.5772854896656332, accuracy 0.5665198237885463. The current chess file reproduces the 1 Dec 2026 walk-forward of champion 0.3.0-draft.

Shared evaluation: 2024-01-26 to 2026-10-25. Warm-up left out 203 matches. The first scored match had 203 earlier matches. Refits: 206. Class counts in the evaluation: 445, 1188, 434.

| Method | n | Log loss | Brier | Accuracy | ECE | Log-loss gain | Meets 0.01 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| champion | 2067 | 0.9575185056182508 | 0.5716044274109398 | 0.5766811804547654 | 0.044171104790526286 |  |  |
| platt | 2067 | 0.9577918417925065 | 0.5711542616963377 | 0.5747460087082729 | 0.02843624708645135 | -0.00027333617425573387 | false |
| isotonic | 2067 | 0.9722649447630125 | 0.5710116630813965 | 0.5732946298984035 | 0.025807507776553842 | -0.014746439144761703 | false |
| temperature | 2067 | 0.9571811744707737 | 0.5711482116293872 | 0.5766811804547654 | 0.04717262953030087 | 0.0003373311474771379 | false |

Paired bootstrap of the log-loss gain (champion minus challenger). A positive gain means the challenger had the lower loss.

| Method | Gain | 2.5% | 97.5% | Replicates | Seed |
| --- | ---: | ---: | ---: | ---: | ---: |
| platt | -0.00027333617425573387 | -0.0032702084759306774 | 0.002893239163032931 | 2000 | 20261206 |
| isotonic | -0.014746439144761703 | -0.04864093883763892 | 0.004417853323582091 | 2000 | 20261206 |
| temperature | 0.0003373311474771379 | -0.0018423368826761626 | 0.002752499695465157 | 2000 | 20261206 |

Reliability bins are 10 equal-width bins of the favourite probability. Empty bins are omitted here and are stored as count 0 in the JSON.

### chess champion

| Bin | Count | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.3–0.4 | 3 | 0.387747836344956 | 0.6666666666666666 |
| 0.4–0.5 | 237 | 0.4686019597786189 | 0.5780590717299579 |
| 0.5–0.6 | 1824 | 0.5409253161831987 | 0.5762061403508771 |
| 0.6–0.7 | 3 | 0.6095472344200207 | 0.6666666666666666 |

### chess platt

| Bin | Count | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.4–0.5 | 188 | 0.4767977565777378 | 0.5319148936170213 |
| 0.5–0.6 | 1871 | 0.5530499233348833 | 0.5788348476750401 |
| 0.6–0.7 | 8 | 0.6034865595154596 | 0.625 |

### chess isotonic

| Bin | Count | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.3–0.4 | 1 | 0.3935073815304965 | 0 |
| 0.4–0.5 | 342 | 0.468097591712167 | 0.5116959064327485 |
| 0.5–0.6 | 1523 | 0.5567613461766532 | 0.5810899540380827 |
| 0.6–0.7 | 201 | 0.6169775234566655 | 0.6218905472636815 |

### chess temperature

| Bin | Count | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.3–0.4 | 10 | 0.3875811192423357 | 0.2 |
| 0.4–0.5 | 378 | 0.4632912912021619 | 0.5476190476190477 |
| 0.5–0.6 | 1655 | 0.5466062505098267 | 0.5836858006042296 |
| 0.6–0.7 | 24 | 0.608855553546294 | 0.7083333333333334 |

No challenger meets the 0.01 margin. The champion stays.

## What the model card should show

Pages: `/methodology/model-cards/cricket-0-2-0-draft`, `/methodology/model-cards/chess-0-3-0-draft`, `/predictions/model-card`.

- For each live champion, four rows on the same matches after the warm-up: uncalibrated champion, Platt scaling, isotonic regression, temperature scaling.
- Each row: n, log loss, Brier, accuracy, ECE, and for a challenger the log-loss gain versus the champion and whether it meets the 0.01 margin.
- The protocol: expanding window, strictly earlier dates, warm-up of 200 matches and 20 of each class, refit once per match date, 10 equal-width bins on the favourite probability.
- That nothing was promoted. The margin is necessary and a sign-off from Damon is still required.
- The command, the commit and the generatedAt stored in this file. The card rounds nothing on these four rows: it prints the JSON numbers.
- The existing disclaimer and the BeGambleAware link, which the card pages already carry.

## Reproduce

```bash
npm run backtest:calibration
```

The `commit` field is HEAD when the command ran. A later commit that only adds this report changes that field and leaves the scores unchanged. Re-running on a dirty `calibration.ts` or `backtest-calibration.ts` is refused.

