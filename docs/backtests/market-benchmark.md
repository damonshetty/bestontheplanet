# Cricket forecast against pre-match closing prices

For demonstration only, not betting advice. 18+ if you gamble.

Responsible gambling: [BeGambleAware](https://www.begambleaware.org/).

This is an offline methodology check. It is not a tip, and it is not loaded by the public site. The site still shows probabilities only. `src/lib/indexing.ts` is unchanged.

Run on **2026-12-06** with `npm run benchmark:market`. Unrounded figures are in `data/backtests/market-benchmark.json`.

## What was compared

The model is the published 0.2.0-draft walk-forward. Each matched match is forecast from results on earlier dates only, inside the 12-month window, with the same code that produced data/backtests/report.json. Per-match probabilities are not stored in that report, so they are recomputed here from the current cricket.json. Ratings for a matched match still see every earlier scoreable match, including matches the odds file does not cover.

The market's mean log loss is lower by 0.036029. The bootstrap interval contains zero, so this sample does not separate the two mean log losses.

Paired log-loss difference (model minus market) on 211 matches: **0.036029**. Bootstrap 95% interval, 4000 resamples, seed 20261206: **-0.002793** to **0.073070**. Resample matches with replacement. The interval is the 2.5 and 97.5 percent type-7 quantiles of the resampled mean of (model log loss − market log loss).

On 89 matches the model's log loss was lower. On 122 the market's was lower. 0 were level at the comparison tolerance.

On this overlap the model's log loss is also higher than the coin flip: 0.696139 against 0.693147.

## Overlap

|  | n | Accuracy | Brier | Log loss | Mean p(winner) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Model 0.2.0-draft | 211 | 0.530806 | 0.502441 | 0.696139 | 0.508605 |
| Market, margin removed | 211 | 0.582938 | 0.470061 | 0.660111 | 0.548448 |
| Coin flip | 211 | 0.000000 | 0.500000 | 0.693147 | 0.500000 |
| Home team wins | 211 | 0.540284 | 0.748815 | 12.028276 | 0.597156 |
| Home team wins, home matches only | 187 | 0.609626 | 0.780749 | 13.483052 | 0.609626 |
| Higher-rated team wins (pre-match site Elo) | 211 | 0.530806 | 0.938389 | 16.205397 | 0.530806 |

Log loss is the mean of −ln(p) on the actual winner, with p floored at 1e-15, the same floor as `src/lib/predictions/metrics.ts`. Accuracy is a sole pick: the unique highest probability has to be the winner, and a tie for the highest probability scores 0. Brier is the multiclass score, the sum of squared errors across outcomes. A two-way coin flip scores 0.5. The study that published this file reports a one-probability squared error, which is half of that two-way multiclass score when the two probabilities add to 1.

“Home team wins” puts probability 1 on the venue home side stored in `cricket.json`, and 1/2 when that file has no home side. That is a hard pick, separate from the walk-forward home rate in the stored backtest report. “Higher-rated team wins” puts probability 1 on the higher pre-match site Elo (`forecast.ratings[].rating` from the 0.2.0 walk-forward). Equal Elos, within 1e-6, split both sides. A miss on either hard pick is charged the 1e-15 floor, which is why those log losses are large. The same rule produces the stored report’s “Higher engine rating” row.

Venue home side named on 187 of 211 matched matches.

### By format

#### ODI (191)

|  | n | Accuracy | Brier | Log loss | Mean p(winner) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Model 0.2.0-draft | 191 | 0.502618 | 0.513241 | 0.707410 | 0.502600 |
| Market, margin removed | 191 | 0.554974 | 0.489154 | 0.681622 | 0.535220 |
| Coin flip | 191 | 0.000000 | 0.500000 | 0.693147 | 0.500000 |
| Home team wins | 191 | 0.554974 | 0.740838 | 12.003817 | 0.604712 |
| Higher-rated team wins (pre-match site Elo) | 191 | 0.513089 | 0.973822 | 16.817310 | 0.513089 |

#### T20I (20)

|  | n | Accuracy | Brier | Log loss | Mean p(winner) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Model 0.2.0-draft | 20 | 0.800000 | 0.399306 | 0.588501 | 0.565952 |
| Market, margin removed | 20 | 0.850000 | 0.287727 | 0.454677 | 0.674770 |
| Coin flip | 20 | 0.000000 | 0.500000 | 0.693147 | 0.500000 |
| Home team wins | 20 | 0.400000 | 0.825000 | 12.261859 | 0.525000 |
| Higher-rated team wins (pre-match site Elo) | 20 | 0.700000 | 0.600000 | 10.361633 | 0.700000 |

### Calibration

Bins are the forecast probability of the highest outcome, in steps of 0.1. Observed frequency is how often that outcome won. The highest outcome is the first maximum when two probabilities are equal, which is the rule in `aggregateMetrics`. A sole-pick tie still scores 0 for accuracy.

#### Model

| Bin | Count | Mean predicted | Observed frequency |
| --- | ---: | ---: | ---: |
| 0.0–0.1 | 0 | n/a | n/a |
| 0.1–0.2 | 0 | n/a | n/a |
| 0.2–0.3 | 0 | n/a | n/a |
| 0.3–0.4 | 0 | n/a | n/a |
| 0.4–0.5 | 0 | n/a | n/a |
| 0.5–0.6 | 143 | 0.545631 | 0.510490 |
| 0.6–0.7 | 54 | 0.628752 | 0.555556 |
| 0.7–0.8 | 14 | 0.729468 | 0.642857 |
| 0.8–0.9 | 0 | n/a | n/a |
| 0.9–1.0 | 0 | n/a | n/a |

#### Market

| Bin | Count | Mean predicted | Observed frequency |
| --- | ---: | ---: | ---: |
| 0.0–0.1 | 0 | n/a | n/a |
| 0.1–0.2 | 0 | n/a | n/a |
| 0.2–0.3 | 0 | n/a | n/a |
| 0.3–0.4 | 0 | n/a | n/a |
| 0.4–0.5 | 0 | n/a | n/a |
| 0.5–0.6 | 77 | 0.562812 | 0.467532 |
| 0.6–0.7 | 75 | 0.645559 | 0.586667 |
| 0.7–0.8 | 37 | 0.753857 | 0.621622 |
| 0.8–0.9 | 21 | 0.842224 | 0.904762 |
| 0.9–1.0 | 1 | 0.916100 | 1.000000 |

#### ODI, model

| Bin | Count | Mean predicted | Observed frequency |
| --- | ---: | ---: | ---: |
| 0.0–0.1 | 0 | n/a | n/a |
| 0.1–0.2 | 0 | n/a | n/a |
| 0.2–0.3 | 0 | n/a | n/a |
| 0.3–0.4 | 0 | n/a | n/a |
| 0.4–0.5 | 0 | n/a | n/a |
| 0.5–0.6 | 134 | 0.545610 | 0.485075 |
| 0.6–0.7 | 46 | 0.629651 | 0.543478 |
| 0.7–0.8 | 11 | 0.728789 | 0.545455 |
| 0.8–0.9 | 0 | n/a | n/a |
| 0.9–1.0 | 0 | n/a | n/a |

#### ODI, market

| Bin | Count | Mean predicted | Observed frequency |
| --- | ---: | ---: | ---: |
| 0.0–0.1 | 0 | n/a | n/a |
| 0.1–0.2 | 0 | n/a | n/a |
| 0.2–0.3 | 0 | n/a | n/a |
| 0.3–0.4 | 0 | n/a | n/a |
| 0.4–0.5 | 0 | n/a | n/a |
| 0.5–0.6 | 74 | 0.562234 | 0.445946 |
| 0.6–0.7 | 71 | 0.644568 | 0.577465 |
| 0.7–0.8 | 30 | 0.752393 | 0.600000 |
| 0.8–0.9 | 16 | 0.841519 | 0.875000 |
| 0.9–1.0 | 0 | n/a | n/a |

#### T20I, model

| Bin | Count | Mean predicted | Observed frequency |
| --- | ---: | ---: | ---: |
| 0.0–0.1 | 0 | n/a | n/a |
| 0.1–0.2 | 0 | n/a | n/a |
| 0.2–0.3 | 0 | n/a | n/a |
| 0.3–0.4 | 0 | n/a | n/a |
| 0.4–0.5 | 0 | n/a | n/a |
| 0.5–0.6 | 9 | 0.545953 | 0.888889 |
| 0.6–0.7 | 8 | 0.623582 | 0.625000 |
| 0.7–0.8 | 3 | 0.731958 | 1.000000 |
| 0.8–0.9 | 0 | n/a | n/a |
| 0.9–1.0 | 0 | n/a | n/a |

#### T20I, market

| Bin | Count | Mean predicted | Observed frequency |
| --- | ---: | ---: | ---: |
| 0.0–0.1 | 0 | n/a | n/a |
| 0.1–0.2 | 0 | n/a | n/a |
| 0.2–0.3 | 0 | n/a | n/a |
| 0.3–0.4 | 0 | n/a | n/a |
| 0.4–0.5 | 0 | n/a | n/a |
| 0.5–0.6 | 3 | 0.577067 | 1.000000 |
| 0.6–0.7 | 4 | 0.663150 | 0.750000 |
| 0.7–0.8 | 7 | 0.760129 | 0.714286 |
| 0.8–0.9 | 5 | 0.844480 | 1.000000 |
| 0.9–1.0 | 1 | 0.916100 | 1.000000 |

## Source

Downloaded **2026-12-06** from https://zenodo.org/api/records/23825718/files/cricket_2023_2026_closing_prices_vs_results.csv/content

- Record: https://zenodo.org/records/23825718
- DOI: https://doi.org/10.5281/zenodo.23825718
- Study: https://betbetter.world/studies/cricket-favourites-2023-2026
- Licence: CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Zenodo `license.id` is `cc-by-4.0`.
- Credit: Edward Glush, Bet Better (betbetter.world). Cricket 2023-2026 favourites: closing odds vs results.
- Zenodo publication date: 2026-10-31
- Bytes: 42405
- MD5: `7e19e825c50c6421618bda94c5eb2ff2`
- SHA-256: `546b3479323d96925a44eeb67d723456f0210d17824fe3841beb02ea79393960`

CC BY 4.0 allows redistribution with that credit. This repository stores the aggregate scores only. The CSV is written under `data/backtests/cache/`, which git ignores.

The file has 424 data rows.

| Format label | Count |
| --- | ---: |
| One-day internationals (ODI) | 250 |
| Caribbean Premier League (T20) | 94 |
| The Hundred (men) | 34 |
| The Hundred (women) | 24 |
| T20 internationals | 22 |

| Gender | Count |
| --- | ---: |
| Men | 400 |
| Women | 24 |

On the matched rows, the number of books averaged is 3–17, mean 8.65.

## How the prices were turned into probabilities

The scored column is home_no_vig_close_prob. The study says each book’s two prices were turned into chances and scaled so the two teams add to 100%, then averaged across at least three books. That scaling is proportional normalisation. The CSV does not contain the decimal prices or a per-match overround, so this run cannot recompute the margin. The other side is 1 minus the published probability, and the pair already adds to 1. The study’s average cut across all 424 matches is 5.35%, which is not a per-match input here.

Proportional normalisation divides each raw implied probability, 1 divided by the decimal price, by the sum of those raw values. The overround is that sum minus 1. A book whose raw values already add to 1 is unchanged. A Test draw is a third price in the same sum when the caller has one.

src/lib/market/devig.test.ts checks the formula, including a three-outcome book whose middle price is the draw.

## Draws, ties and Tests

The file has no Test label and no draw price. The study leaves out matches with no result, ties and super overs. The 0.2.0 forecast is two-way, and the stored winner sample already excludes Test draws. Three-way proportional normalisation is tested and is not applied to these rows. The column named home_team is the side the books list first. Venue home, used only by the home-team baseline, comes from cricket.json.

## Matching

- Keep a row only when gender is Men and the format label is “One-day internationals (ODI)” or “T20 internationals”. Those map to odi and t20. League rows and women’s rows stay in the file counts and do not join.
- A backtest candidate is a scoreable cricket.json row with a winner. The winner is personId when outcome is win, and opponentId when outcome is loss.
- The key is the calendar date, the format, and the two team names after trimming. Names are compared exactly, with no alias table and no one-day shift. The file’s home_team column is the side the books list first, not the venue home side in cricket.json.
- Exactly one scoreable backtest row may carry that key. Zero rows, or more than one, leaves the odds row unused. Two odds rows that claim the same match are both unused.
- The file’s home_won flag has to agree with whether the listed side is the backtest winner. A disagreement is unused.
- n_books below 3 is rejected at parse time. The study’s rule is three or more books.
- Closing prices are the last pre-match prices in the study, and the study says they are usually set after the toss. The 0.2.0 forecast does not read a toss.

| | Count |
| --- | ---: |
| Men's international rows in the file | 272 |
| Of those, inside the cricket.json window | 213 |
| Matched | 211 |
| No backtest match | 59 |
| No match, dated before the window | 59 |
| No match, dated after the window | 0 |
| More than one backtest match | 0 |
| More than one odds row for one match | 2 |
| Result disagreed | 0 |
| Scoreable backtest rows | 2242 |

| Matched by format | Count |
| --- | ---: |
| odi | 191 |
| t20 | 20 |

| Scoreable backtest rows by format | Count |
| --- | ---: |
| t20 | 1771 |
| odi | 357 |
| test | 114 |

| Matched result labels | Count |
| --- | ---: |
| winner | 211 |

Match rate against every scoreable row in the current cricket file: 0.0941 (211 / 2242). Match rate against men's international rows inside the file's window: 0.9906 (211 / 213).

195 of the 211 matched matches are dated on or before 2026-10-14, the last day of the stored full-sample report.

## The match list and the stored walk-forward

`data/backtests/cricket.json`, checked 2026-12-01, window 2023-10-01 to 2026-12-01. 2302 records, 2242 scoreable. Contains information from Cricsheet (https://cricsheet.org/) which is made available under the ODC Attribution License (https://opendatacommons.org/licenses/by/1.0/).

Stored `data/backtests/report.json` (0.2.0-draft, checked 2026-10-25) scores 2177 matches from 2023-10-01 to 2026-10-14. Accuracy 0.597611, multiclass Brier 0.462578, log loss 0.654518. Full-sample figures copied from the stored report. They are not the overlap, and this command does not rewrite that file.

## Other sources that were checked and not used

These were read on 6 December 2026. None of them is the file this benchmark scores.

**The Odds API** ([historical odds](https://the-odds-api.com/historical-odds-data/), [terms](https://the-odds-api.com/terms-and-conditions.html), last updated 31 August 2026). Historical snapshots need a paid plan and an API key. The terms forbid reselling or redistributing the feed as a standalone data product, and they allow a registered user to store the data and to publish derived research. Cricket history on their coverage table starts in 2020 for Tests and ODIs and on 10 August 2022 for international T20s. The static homepage lists plan sizes 20K, 100K and 5M and does not include dollar prices in the HTML fetched that day. This run did not create an account. The WorkflowHub catalogue for the Bet Better CSVs says the closing moneylines come from this API. The scored file is Bet Better’s CC BY derivative, not a download from the API.

**Betfair Historical Data.** The [data scientists’ guide](https://betfair-datascientists.github.io/data/usingHistoricDataSite/) says the archive needs a Betfair login, including the free Basic tier (one-minute last traded price, no volume), which still goes through a purchase step. Advanced and Pro are paid; that page does not list a flat price. These are exchange trades, not a fixed pre-match book. The legal terms sit behind the login, so this run did not verify a redistribution clause from the contract itself.

**YorkerAPI** ([pricing](https://yorkerapi.com/pricing), fetched 6 December 2026). An account is required. The free allowance is 500 credits a month. `get_odds` costs 5 credits a call. Paid plans on that page are $19 a month (10,000 credits), $49 (30,000), $149 (125,000) and $299 (300,000). Their coverage note says per-sportsbook match-winner prices from mid-2020, including internationals. The free month does not cover a full history, and the terms on that page forbid passing the data on as a dataset. Not used.

**OddsPortal.** The [terms PDF](https://backend.oddsportal.com/files/tou_2_web_en_v2.pdf) limits the site to personal use, forbids automated requests, and forbids scraping or extracting a substantial part of the database without consent. Not used.

**Kaggle** `eddieglush/closing-odds-vs-results-14-sports-leagues` is the same Bet Better study, marked CC BY 4.0. Downloading it asks for a Kaggle account. The Zenodo record of the same file does not.

**Zenodo 10.5281/zenodo.22986085**, Bet Better Market Prices Dataset 2026, is also CC BY 4.0 and does contain a `bookmaker_price` column. The record covers 6,131 markets from 18 May 2025 to 18 September 2026 across 12 sports. The file downloaded while checking (MD5 `8e1341df20a0ca84321c2f5854de5965`, the Zenodo checksum) has 43 cricket rows, and the first is a Hundred match rather than a men’s international in this backtest. It was not scored.

**football-data.co.uk.** `notes.txt`, fetched 6 December 2026, is a football results and odds schema. `data.php` says the files are for league match prediction. There is no cricket file. Not used.

**Cricsheet** ([downloads](https://cricsheet.org/downloads/), fetched 6 December 2026) publishes match files and does not list an odds download. The match list in this repo stays under the ODC-By credit already stored on `data/backtests/cricket.json`.

**Sportmonks** terms, read the same day, require an account and forbid reproduction or redistribution of their data without written consent. Not used. A current price was not taken from a pricing page.

