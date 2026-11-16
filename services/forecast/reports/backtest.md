# Forecast backtest

Synthetic fixture only. This is not a claim about real chess or cricket, and it is not a public tip.

Generated at **2026-11-16T17:39:03.7198130+00:00** from `fixtures/history.json`.

Each sport is split on its own timeline. A fold trains on every earlier match and tests the next window. The training maximum start is strictly before the test minimum start, and no match id is in both. The ML.NET model is fit again on each training window. The baseline is the Glicko-2 expected score and is not fit. Metrics below use the test windows only.

Minimum training rows: **48**. Test window: **16**.

Lower Brier and lower log loss are better. Brier is the multiclass sum of squared errors. Log loss is the natural log of the probability on the outcome that happened, floored at 1e-15.

## Comparison

| Sport | Model | n | Accuracy | Brier | Log loss |
| --- | --- | ---: | ---: | ---: | ---: |
| chess | baseline-glicko2 | 48 | 0.6875 | 0.4537 | 0.7971 |
| chess | mlnet-sdca | 48 | 0.6458 | 0.4791 | 0.9726 |
| cricket | baseline-glicko2 | 48 | 0.8542 | 0.2880 | 0.4616 |
| cricket | mlnet-sdca | 48 | 0.8958 | 0.2130 | 0.3424 |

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
| 0.3–0.4 | 3 | 0.3668 | 0.3333 |
| 0.4–0.5 | 9 | 0.4421 | 0.3333 |
| 0.5–0.6 | 10 | 0.5430 | 0.7000 |
| 0.6–0.7 | 6 | 0.6323 | 0.6667 |
| 0.7–0.8 | 5 | 0.7273 | 0.4000 |
| 0.8–0.9 | 6 | 0.8663 | 1.0000 |
| 0.9–1.0 | 9 | 0.9327 | 0.8889 |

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
| 0.5–0.6 | 7 | 0.5352 | 0.8571 |
| 0.6–0.7 | 6 | 0.6525 | 0.6667 |
| 0.7–0.8 | 8 | 0.7760 | 0.8750 |
| 0.8–0.9 | 5 | 0.8375 | 1.0000 |
| 0.9–1.0 | 22 | 0.9505 | 0.9545 |

The site's public pages are unchanged. These numbers stay in this report.
