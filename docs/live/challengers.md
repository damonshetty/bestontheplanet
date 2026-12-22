# Challenger models

The live champion stays the Elo-style rating in `data/live/track.json`. Cricket and chess also score five extra challengers beside the logistic regression: gradient-boosted trees, Glicko-2, an ordered logit, a small neural net, and a random forest. The nightly job does not fit a challenger and does not promote one. After it refreshes Cricsheet results, it incrementally updates `data/live/elo-cricket.json` and `data/live/glicko-cricket.json` from matches after each file's `asOfDate`. That step takes seconds. It does not refit the batch-fit weights in `data/live/cricket-challenger-state.json`, does not change the cricket champion `cricket-0.2.0-draft`, and does not rewrite locked probabilities. After the champion has locked and scored, it also updates the saved chess Elo and Glicko-2 state from newly completed games and leaves the batch-fit chess weights unchanged.

## What is fit

Cricket is binary. The feature is the champion’s pre-match blended Elo gap, divided by 400. Side A is the alphabetically first side, so the label does not depend on who won. A home flag is +1, −1 or 0. There is no intercept. Home is kept only when it lowers log loss on the training matches, and only when at least 30 of those matches have a home side. The decision uses training matches only.

Chess is multinomial: White win, draw, Black win. The features are an intercept for a White win, an intercept for a draw, and the pre-match blended gap of White minus Black, divided by 400. The gap is taken before the champion’s White-offset bonus. The champion probability still includes that bonus and the draw curve. Chess rows have no home side, so a home flag does not apply. White’s first move is the intercept, not a venue.

Both fits are Newton’s method in `src/lib/challengers/logistic.ts`, with a ridge of 0.0001. Nothing is sent to a hosted model.

The extra chess models are also pure TypeScript. They use the same pre-match rating gap, except Glicko-2, which keeps its own rating, rating deviation and volatility from the classical games in `data/backtests/chess.json`. No FIDE rating is an input. White advantage and the draw curve for Glicko-2 are fit on the training games only. The forest temperature is also chosen on the training games only. Held-out games never enter a fit. Glicko-2 ratings on a date use earlier dates only.

The extra cricket models reuse those same TypeScript primitives. Cricket evaluation is two-way: a win for either side. Draws and ties are stored and not scored, so there is no draw category. The ordered logit is the two-outcome cumulative link: one cut between a win for side B and a win for side A. Side A is the alphabetically first side. Gradient-boosted trees, the ordered logit, the small neural net and the random forest use the pre-match rating gap and the home flag. Glicko-2 keeps its own rating, rating deviation and volatility from the decisive matches in the merged Cricsheet files. Home advantage for Glicko-2 is fit on the training matches only. Cricket has no draw curve. Held-out matches never enter a fit. Glicko-2 ratings on a date use earlier dates only.

The latest cricket Glicko-2 team state is saved in `data/live/glicko-cricket.json`: rating, rating deviation, volatility and last match date for each side, plus `asOfDate`, `matchCount`, the training `homeElo` and the Glicko-2 parameters. `updateGlickoCricketFromState` applies only matches strictly after `asOfDate` and keeps the same-day morning-rating rule. `predictFromGlickoCricketState` scores an upcoming fixture from that saved state. `npm run glicko:cricket` rebuilds the file. `npm run glicko:cricket -- --incremental` continues from the saved state.

The cricket Elo champion is a rolling 12-month rating, not a career Elo. `data/live/elo-cricket.json` stores each team's Elo, rating deviation, form and blended rating, plus `asOfDate`, `matchCount`, the window and half-life, and the in-window results needed to rebuild that rating exactly. `updateEloCricketFromState` applies only scoreable matches strictly after `asOfDate`. A forecast for a later date uses the day before that fixture, so same-day results stay out.

`data/live/cricket-challenger-state.json` stores the five batch-fit challengers: logistic regression, ordered logit, gradient-boosted trees, random forest and the small neural net. Each fit records `trainedThrough`, the training match count, and the feature list. These models are not updated match by match. Their saved weights and trees pair with the incrementally updated Elo rating gap and home flag, so an upcoming match can be scored without refitting on the 6,127 training matches.

`predictAllCricketModelsFromState` loads those three files and scores one upcoming fixture across all seven models. It does not read the historical match archive. `npm run cricket:state` rebuilds the files. `npm run cricket:state -- --incremental` updates the Elo and Glicko-2 state and leaves the batch-fit weights unchanged. The nightly refresh runs that same incremental update and commits the saved state files with the other `data/live/*` outputs. The held-out comparison still walks the full history, so the published scores do not depend on the saved files.

The chess Elo champion is also a rolling 12-month rating. `data/live/elo-chess.json` stores each player's Elo, rating deviation, form and blended rating, plus `asOfDate`, `matchCount`, the window and half-life, the 0.3.0 White-offset fit, and the scoreable games needed to rebuild that rating. The White offset and draw curve are fit on every earlier game, including games that have left the 12-month window, so the file keeps the full classical history rather than the in-window slice alone. `updateEloChessFromState` applies only scoreable games strictly after `asOfDate`. A forecast for a later date uses the day before that game, so same-day results stay out.

The latest chess Glicko-2 player state is saved in `data/live/glicko-chess.json`: rating, rating deviation, volatility and last game date for each player, plus `asOfDate`, `matchCount`, the training `whiteElo`, `nu0` and `nuSlope`, and the Glicko-2 parameters. `updateGlickoChessFromState` applies only games strictly after `asOfDate` and keeps the same-day morning-rating rule. `predictFromGlickoChessState` scores an upcoming game from that saved state. `npm run glicko:chess` rebuilds the file. `npm run glicko:chess -- --incremental` continues from the saved state.

`data/live/chess-challenger-state.json` stores the five batch-fit challengers: multinomial logistic regression, ordered logit, gradient-boosted trees, random forest and the small neural net. Each fit records `trainedThrough`, the training game count, and the feature list. These models are not updated game by game. Their saved weights and trees pair with the incrementally updated Elo rating gap, so an upcoming game can be scored without refitting on the 1,643 training games.

`predictAllChessModelsFromState` loads those three files and scores one upcoming game across all seven models, returning White, draw and Black probabilities. It does not read the historical game archive. `npm run chess:state` rebuilds the files. `npm run chess:state -- --incremental` updates the Elo and Glicko-2 state and leaves the batch-fit weights unchanged. The nightly refresh runs that incremental update after the champion has locked and scored.

## Cut-offs

A match is scored with a fit that has not seen it.

- Cricket training is every decisive match on or before 31 December 2025. Held-out matches start on 4 January 2026 and run through the latest scoreable match in the merged Cricsheet files. The long file supplies the history back to 27 June 2002. Matches after 25 October 2026 come from `data/backtests/cricket.json`.
- Chess training is every game on or before 27 October 2025. Held-out games are on or after 31 October 2025, through the latest game in the date-corrected `data/backtests/chess.json`. `data/backtests/chess-long.json` is not used, because those dates were not corrected and a stamped event date would leak later rounds into earlier ones. Locked chess games are scored beside the champion the same way as cricket, with White, draw and Black.

The rating gap for a match uses the champion engine on results from earlier dates only, inside the published 12-month window. Same-day results stay out, which is the same cut the engine uses.

Locked fixtures get their own cut-off: the UK date of the start. The fit uses matches strictly before that date. The champion probability on that row is the locked value, copied and not recomputed.

## Scores

Log loss, Brier and accuracy use the same definitions as the champion. Brier is the multiclass score. A two-outcome coin flip scores 0.5. A three-outcome coin flip scores 0.6667. Accuracy counts a hit only when one outcome has a strictly higher probability, so a coin flip scores zero accuracy.

The 0.01 held-out log-loss bar is reported. Clearing it does not promote the challenger.

## Files

`npm run challengers` writes two files. Only the second is committed.

- `data/live/challengers.json` — a local shadow: coefficients and one row per held-out match. It is gitignored. The page and the tests do not read it. Run the command again to rebuild it. `promotion` is `manual-only` and `altersLockedForecasts` is false.
- `src/lib/forecasts/challenger-public.json` — the summary and the locked side-by-side rows. The forecasts page imports this file, and the tests check it.
- `data/live/glicko-cricket.json` — the cricket Glicko-2 state after the latest decisive match. Future Glicko-2 updates can start from this file.
- `data/live/elo-cricket.json` — the cricket Elo champion state, including the rolling-window results needed for exact parity.
- `data/live/cricket-challenger-state.json` — fitted logistic, ordered-logit, GBDT, forest and neural-net artifacts for instant inference.
- `data/live/elo-chess.json` — the chess Elo champion state, including the classical games needed for exact parity.
- `data/live/glicko-chess.json` — the chess Glicko-2 state after the latest classical game. Future Glicko-2 updates can start from this file.
- `data/live/chess-challenger-state.json` — fitted multinomial logistic, ordered-logit, GBDT, forest and neural-net artifacts for instant inference.

The command does not write `data/live/track.json`.

## Promoting one

Promotion is manual only. A person would edit the champion in the track by hand, after reading the shadow file. That edit must not change a forecast that is already locked. There is no flag in the nightly job that turns promotion on.
