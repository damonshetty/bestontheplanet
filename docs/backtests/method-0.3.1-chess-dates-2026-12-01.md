# Chess 0.3.0 re-run on corrected game dates

Checked on **2026-12-01**. The program finished just after midnight UTC. Nothing here was promoted. The live chess champion is still **0.3.0-draft**. This run did not open Payload and did not overwrite `data/backtests/report-0.3.1.json`.

Figures below are rounded to 4 decimal places from `data/backtests/report-0.3.1-chess-dates-2026-12-01.json`. The unrounded values are in that file. Re-run with `npm run backtest:chess-dates`.

The 29 Nov 2026 date fix gave each game its own date, instead of stamping some events (including Norway Chess 2026) with a single start date such as 2026-05-24. `data/backtests/chess.json` was already corrected on 2026-11-29. The 1 Nov 2026 study in `report-0.3.1.json` was run on the pre-fix file. This re-run uses the same engine, the same published K 24, half-life 6 months and recent-weight 1, and does not search the White / slope or K grids.

The calendar split is the same cut as the 1 Nov study: training games on or before **2025-10-27**, held-out games on or after **2025-10-31**. A fresh 25% of unique dates would have moved the cut to 2025-12-02, because spreading previously stamped events across many days added unique dates mostly in the later part of the file. After the fix, no game falls on 2025-10-27 or 2025-10-31, so the last occupied training date is 2025-10-01 and the first occupied held-out date is 2025-11-01. Held-out size rose from 611 to 627 games because 16 games moved into that window once their dates were corrected. `data/backtests/chess-long.json` was not date-corrected and was not re-scored here.

Lichess broadcasts are CC0.

## All 2,270 games

| Row | n | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| Engine 0.3.0-draft, before the date fix (1 Nov 2026) | 2270 | 0.5665 | 0.5773 | 0.9665 |
| Engine 0.3.0-draft, corrected dates (1 Dec 2026) | 2270 | 0.5665 | 0.5773 | 0.9662 |
| Three-way coin | 2270 | 0.0000 | 0.6667 | 1.0986 |
| Draw-rate baseline, corrected dates | 2270 | 0.5683 | 0.5787 | 0.9705 |
| FIDE logistic baseline, corrected dates | 2270 | 0.2877 | 0.7569 | 1.2533 |

The coin and FIDE logistic all-games rows are unchanged at 4 decimal places (the FIDE baseline does not use the walk-forward dates). The engine’s all-games log loss improved only slightly, from 0.9665 to 0.9662.

## Held-out games, same calendar cut

Structural White offset and draw slope are frozen on the training prefix, as in the 1 Nov study. Published K, half-life and recent-weight are used. The 1 Nov file did not store held-out baselines, so only the engine row can be compared directly.

| Row | n | Accuracy | Brier | Log loss |
| --- | ---: | ---: | ---: | ---: |
| Engine 0.3.0-draft, before the date fix (1 Nov 2026) | 611 | 0.6137 | 0.5502 | 0.9273 |
| Engine 0.3.0-draft, corrected dates (1 Dec 2026) | 627 | 0.6156 | 0.5492 | 0.9255 |
| Three-way coin | 627 | 0.0000 | 0.6667 | 1.0986 |
| Draw-rate baseline, corrected dates | 627 | 0.6156 | 0.5492 | 0.9311 |
| FIDE logistic baseline, corrected dates | 627 | 0.2536 | 0.7772 | 1.2853 |

The frozen fit on the training prefix is White **+120**, ν0 **2.4**, slope **1.5**, from 1,643 earlier games (it was 1,659 on 1 Nov). The expanding walk-forward fit on all 2,270 games is White +120, ν0 2.4, slope 3, the same as the 1 Nov expanding fit.

## Verdict

The date-corrected 0.3.0-draft rating still beats both a three-way coin (log loss 1.0986) and the FIDE logistic baseline (1.2533 on all games, 1.2853 held-out). Held-out log loss is 0.9255, a small improvement on the pre-fix 0.9273, on a slightly larger held-out set. The engine also remains a little better than the walk-forward draw-rate baseline (0.9662 against 0.9705 on all games; 0.9255 against 0.9311 held-out). The numbers moved only a little, so the 29 Nov date fix does not change the earlier conclusion.
