# Forecast backtest

Synthetic fixture only. This is not a claim about real chess or cricket, and it is not a public tip.

Generated at **2026-11-16T18:27:30.4894953+00:00** from `fixtures/history.json`.

Each sport is split on its own timeline. A fold trains on every earlier match and tests the next window. The training maximum start is strictly before the test minimum start, and no match id is in both. The ML.NET model is fit again on each training window. The baseline is the Glicko-2 expected score and is not fit. Metrics below use the test windows only.

Minimum training rows: **48**. Test window: **16**.

Lower Brier and lower log loss are better. Brier is the multiclass sum of squared errors. Log loss is the natural log of the probability on the outcome that happened, floored at 1e-15.

## Comparison

| Sport | Model | n | Accuracy | Brier | Log loss |
| --- | --- | ---: | ---: | ---: | ---: |
| chess | baseline-glicko2 | 48 | 0.6875 | 0.4537 | 0.7971 |
| chess | mlnet-sdca | 48 | 0.6458 | 0.4770 | 0.9697 |
| cricket | baseline-glicko2 | 48 | 0.8542 | 0.2880 | 0.4616 |
| cricket | mlnet-sdca | 48 | 0.8750 | 0.2164 | 0.3482 |

## Folds

| Sport | Fold | Train | Test | Train through | Test from | ML |
| --- | ---: | ---: | ---: | --- | --- | --- |
| chess | 0 | 48 | 16 | 2023-02-18 | 2023-02-19 | fit |
| chess | 1 | 64 | 16 | 2023-03-06 | 2023-03-07 | fit |
| chess | 2 | 80 | 16 | 2023-03-22 | 2023-03-23 | fit |
| cricket | 0 | 48 | 16 | 2023-02-19 | 2023-02-20 | fit |
| cricket | 1 | 64 | 16 | 2023-03-07 | 2023-03-08 | fit |
| cricket | 2 | 80 | 16 | 2023-03-23 | 2023-03-24 | fit |

## Calibration

Bins are on the favourite's probability. Observed is how often that favourite happened.

### chess / baseline-glicko2

| Bin | n | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.4–0.5 | 18 | 0.4324 | 0.5000 |
| 0.5–0.6 | 6 | 0.5668 | 0.6667 |
| 0.6–0.7 | 12 | 0.6367 | 0.7500 |
| 0.7–0.8 | 12 | 0.7521 | 0.9167 |

### chess / mlnet-sdca

| Bin | n | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.3–0.4 | 2 | 0.3686 | 0.5000 |
| 0.4–0.5 | 10 | 0.4401 | 0.4000 |
| 0.5–0.6 | 9 | 0.5388 | 0.5556 |
| 0.6–0.7 | 7 | 0.6600 | 0.7143 |
| 0.7–0.8 | 5 | 0.7310 | 0.4000 |
| 0.8–0.9 | 9 | 0.8713 | 1.0000 |
| 0.9–1.0 | 6 | 0.9364 | 0.8333 |

### cricket / baseline-glicko2

| Bin | n | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.5–0.6 | 18 | 0.5700 | 0.7778 |
| 0.6–0.7 | 6 | 0.6719 | 0.5000 |
| 0.7–0.8 | 18 | 0.7444 | 1.0000 |
| 0.8–0.9 | 6 | 0.8407 | 1.0000 |

### cricket / mlnet-sdca

| Bin | n | Mean predicted | Observed |
| --- | ---: | ---: | ---: |
| 0.5–0.6 | 8 | 0.5448 | 0.7500 |
| 0.6–0.7 | 5 | 0.6551 | 0.6000 |
| 0.7–0.8 | 7 | 0.7729 | 1.0000 |
| 0.8–0.9 | 7 | 0.8446 | 0.8571 |
| 0.9–1.0 | 21 | 0.9498 | 0.9524 |

## Bookmaker odds

Beating the market is hard. A small sample proves nothing, including this synthetic one. Difference is model minus market: negative means the model score is lower, which is better. The interval is a bootstrap percentile interval of that paired difference. If it covers zero, the sample does not separate them. Chess has almost no bookmaker markets, so the benchmark is mainly for cricket. These prices are fictional.

| Sport | Model | Book | n | Model Brier | Market Brier | Brier difference | 95% interval | Model log loss | Market log loss | Log loss difference | 95% interval |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | --- |
| chess | baseline-glicko2 | fixture-book | 48 | 0.4537 | 0.4537 | -0.0000 | -0.0000 to -0.0000 | 0.7971 | 0.7971 | -0.0000 | -0.0000 to -0.0000 |
| chess | mlnet-sdca | fixture-book | 48 | 0.4770 | 0.4537 | 0.0233 | -0.0385 to 0.0910 | 0.9697 | 0.7971 | 0.1726 | -0.0666 to 0.5541 |
| cricket | baseline-glicko2 | fixture-book | 48 | 0.2880 | 0.2880 | -0.0000 | -0.0000 to -0.0000 | 0.4616 | 0.4616 | 0.0000 | 0.0000 to 0.0000 |
| cricket | mlnet-sdca | fixture-book | 48 | 0.2164 | 0.2880 | -0.0716 | -0.1253 to -0.0064 | 0.3482 | 0.4616 | -0.1134 | -0.1889 to -0.0121 |

Rolling figures are cumulative through each month of the test windows.

| Sport | Model | Through | n | Model Brier | Market Brier | Brier difference |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| chess | baseline-glicko2 | 2023-02 | 10 | 0.7064 | 0.7064 | -0.0000 |
| chess | baseline-glicko2 | 2023-03 | 41 | 0.4733 | 0.4733 | -0.0000 |
| chess | baseline-glicko2 | 2023-04 | 48 | 0.4537 | 0.4537 | -0.0000 |
| chess | mlnet-sdca | 2023-02 | 10 | 0.9282 | 0.7064 | 0.2218 |
| chess | mlnet-sdca | 2023-03 | 41 | 0.5073 | 0.4733 | 0.0341 |
| chess | mlnet-sdca | 2023-04 | 48 | 0.4770 | 0.4537 | 0.0233 |
| cricket | baseline-glicko2 | 2023-02 | 9 | 0.3121 | 0.3121 | -0.0000 |
| cricket | baseline-glicko2 | 2023-03 | 40 | 0.2864 | 0.2864 | -0.0000 |
| cricket | baseline-glicko2 | 2023-04 | 48 | 0.2880 | 0.2880 | -0.0000 |
| cricket | mlnet-sdca | 2023-02 | 9 | 0.3157 | 0.3121 | 0.0036 |
| cricket | mlnet-sdca | 2023-03 | 40 | 0.1845 | 0.2864 | -0.1019 |
| cricket | mlnet-sdca | 2023-04 | 48 | 0.2164 | 0.2880 | -0.0716 |

The site's public pages are unchanged. These numbers stay in this report.
