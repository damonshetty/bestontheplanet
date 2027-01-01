# Methodology changelog

The public demonstration stays on **0.2.0-draft**. Study version **0.3.0-draft** is cricket and chess only. From 1 Nov 2026 the private chess forecast champion was **0.3.0-draft**. Cricket’s private champion stayed **0.2.0-draft** until 1 Jan 2027. From 1 Jan 2027 the live champions are Glicko-2: **cricket-0.3.0-draft** and **chess-0.4.0-draft**. A promotion does not rewrite a locked prediction. Real-data scores stay in `docs/backtests/`.

## Glicko-2 champions (2027-01-01)

Damon approved promoting Glicko-2 after the December 2026 held-out study in PR #83. New locks use the new champions. Existing locked probabilities, lock times and scored results were not edited.

| Sport | Champion | Held-out n | Log loss | Brier | Previous champion | Gain | 95% interval |
| --- | --- | ---: | ---: | ---: | --- | ---: | --- |
| Cricket | `cricket-0.3.0-draft` | 753 | 0.5689 | 0.3917 | `cricket-0.2.0-draft` 0.6579 / 0.4659 | 0.0890 | 0.0676 to 0.1118 |
| Chess | `chess-0.4.0-draft` | 753 | 0.9156 | 0.5457 | `chess-0.3.0-draft` 0.9302 / 0.5520 | 0.0146 | 0.0047 to 0.0243 |

Cricket Glicko-2 uses career ratings rather than a 12-month window, with a home term fit on training only. Chess Glicko-2 still predicts a draw for almost every game.

## 2026-12-01 (date re-run and live scores)

Chess 0.3.0-draft was re-run on the per-game dates fixed on 29 Nov 2026, with the same published K and the same calendar split. The new figures are in [method-0.3.1-chess-dates-2026-12-01.md](../backtests/method-0.3.1-chess-dates-2026-12-01.md). They replace the pre-fix 0.3.0 numbers on the backtests page. The live champions are unchanged. 17 of the 26 cricket forecasts locked on 25 Oct 2026 were scored from a Cricsheet refresh; 46 December men’s internationals were locked before they started. No chess pairing was pre-registered: no elite classical round-robin starting within about four weeks had a confirmed full player list on Lichess or Wikipedia before round 1. Details are in [scoring-2026-12-01.md](../live/scoring-2026-12-01.md).

## 0.2.0-draft (2026-10-24)

Elo point rating, K scaled by event tier, Glicko-2 rating deviation, 12-month window, six-month half-life. Cricket format weights are Test 1, ODI 0.75, T20 0.55, on one shared rating. Chess Davidson ν is fixed: classical 0.55, rapid 0.35, blitz 0.22, bullet 0.12. No home term. No White first-move term. Test draws are stored and not scored. `npm run retune` searches K (16, 24, 32), half-life (4, 6, 9 months) and recent-weight factor (0.8, 1, 1.25). A new model version needs a held-out log-loss gain of at least 0.01 on at least two events.

## 0.3.0-draft (2026-10-25)

Turned on only when the forecast block sets `cricketContext` or `chessContext`. A 0.2.0 config is unchanged.

Cricket:

- Separate Elo track per format. The step is the same tier-scaled K times the format weight. The forecast rating is `games / (games + 6) × format Elo + 6 / (games + 6) × pooled blended rating`. A format with no games uses the pooled rating. Uncertainty shrink still uses the pooled deviation.
- Home offset, in Elo points, fit by log loss on earlier matches. It is added to the home side after the format mix and before the shrink. A neutral or unknown venue gets 0, and matches with no home side do not move the offset. Grid: −40 to 160 in steps of 20.
- Tests use a Davidson draw parameter fit on earlier matches. Grid: 0.05, 0.15, 0.3, 0.5, 0.8, 1.2, 1.8, 2.5. Limited-overs matches stay two-way. The cold start, before any match, is home 0 and Test ν 0.5.

Chess:

- White’s first-move offset, in Elo points, added to White after the blended rating and before the shrink. White is the player on the White side of the game, which is not the alphabetical side. Grid: 0, 15, 30, 45, 60, 80.
- Davidson ν = max(0.02, ν0 + slope × (average rating − 1500) / 400). Slope is chosen from 0, 0.25, 0.5, 1, 1.5, so a higher-rated pair is at least as drawish as a lower-rated pair. ν0 grid: 0.4, 0.8, 1.2, 1.8, 2.4, 3.2. The cold start is White 0 and ν 0.55, the published classical value.

The headline walk-forward refits those structural parameters on earlier dates only. Same-day matches share one fit and do not train each other. The held-out retune still searches the 0.2.0 K / half-life / recent-weight grid. Structural parameters for a held-out date are frozen on the training prefix (the same last-quarter date cut as 0.2.0). They are not refit on held-out results.

Ties in the grid prefer the smaller absolute offset, then the Test ν closer to 0.5, or for chess the smaller slope and the ν0 closer to 0.55.

The open-data comparison with 0.2.0-draft is in [docs/backtests/method-0.3.0-2026-10.md](../backtests/method-0.3.0-2026-10.md). Cricket’s held-out log loss did not improve. Chess’s did, by more than 0.01, and the live champion was left on 0.2.0-draft.

On 2026-11-01 the chess search grid was widened because the October fit had stopped on the top edge (White 80, slope 1.5). White is now 0, 15, 30, 45, 60, 80, 100, 120, 160, 200. Slope is now 0, 0.25, 0.5, 1, 1.5, 2, 3, 4, 6. ν0 is unchanged. Re-running `npm run backtest:030` uses the wider grid. The October write-up is the narrow-grid result and was not replaced.

## 0.3.1-draft (2026-11-01, study only)

Not a live champion and not a promotion. Three cricket studies, selected with `forecast.cricketStudy`:

- `level` (`0.3.1-level-draft`): a separate home Elo for Tests, ODIs and T20Is, and one Test draw probability.
- `gap` (`0.3.1-gap-draft`): the same home offsets, and a Test draw probability that falls as the pre-match rating gap grows.
- `venue` (`0.3.1-venue-draft`): the gap curve, plus a linear year term and a shrunk ground draw rate.

The draw probability is clipped to 0.01–0.8. Limited-overs matches stay two-way. Parameters are fit on earlier dates only, in the same walk-forward as 0.3.0. The comparison is `npm run backtest:031`. The live champion stays 0.2.0-draft.
The open-data comparison with 0.2.0-draft is in [docs/backtests/method-0.3.0-2026-10.md](../backtests/method-0.3.0-2026-10.md). Cricket’s held-out log loss did not improve. Chess’s did, by more than 0.01, and on 25 Oct 2026 the live champion was left on 0.2.0-draft.

## Chess forecasts promoted to 0.3.0-draft (2026-11-01)

Damon approved this for chess forecasts only. `npm run promote:chess` reran the held-out comparison on `data/backtests/chess.json` and wrote `data/live/track.json`. It did not open Payload, did not publish the site, and did not retune cricket.

Same cut as the October study. Train: 129 dates, 2023-10-12 to 2025-10-27, 1,659 games in the frozen fit. Held out: 43 dates, 2025-10-31 to 2026-10-25, 611 games.

| | Held-out log loss | Accuracy | Brier |
| --- | ---: | ---: | ---: |
| 0.2.0-draft | 1.2978354909343306 | 0.2144026186579378 | 0.7836395292623485 |
| 0.3.0-draft | 0.9252945070439867 | 0.613747954173486 | 0.5477545505914123 |

Gain **0.37254098389034385**, above the 0.01 bar, on 611 games. The narrow-grid fit, frozen on the training prefix and again on all 2,270 games, is White **+80**, ν0 **2.4**, slope **1.5**. A wider grid was not used: on the study branch it raised held-out log loss from 0.9253 to 0.9273.

The K / half-life / recent-weight grid was searched on that 0.3.0 config. Its held-out gain was **0.001239572233688313**, under 0.01, so K stays 24, half-life stays 6 months, and recent-weight stays 1.

`chess-0.2.0-draft` is retired. `chess-0.3.0-draft` is the chess champion, with `chessContext` on, so a new chess lock fits White’s offset and the draw curve on earlier games only. The 26 locked cricket predictions stay on `cricket-0.2.0-draft`. Their probabilities were not edited. `publicSite` stays false and `noindex` stays true.
