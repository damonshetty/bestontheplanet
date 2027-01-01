import { Fragment } from 'react'

import { ScoreMetricHeading } from '@/components/score-metric-heading'
import {
  accuracyPercent,
  CHESS_HELD_OUT,
  CHESS_SPLIT,
  PROMOTED_VERSION_RECORD,
  EXPERIMENT_BY_FORMAT,
  EXPERIMENT_FORMATS,
  EXPERIMENT_SCORES,
  EXPERIMENT_SPLIT,
  EXPERIMENT_TRAIN_LOG_LOSS,
  TEACHING_ENGINE_NOTE,
  TEACHING_PLATT,
  TEACHING_SCORES,
  TEACHING_SPLIT,
  TEACHING_TRAIN_LOG_LOSS,
} from '@/lib/forecasts/historical-backtests'
import type { ForecastSport } from '@/lib/forecasts/results-table'

function ScoreCells({ accuracy, brier, logLoss }: { accuracy: string; brier: string; logLoss: string }) {
  return (
    <>
      <td className="num">{accuracyPercent(accuracy)}</td>
      <td className="num">{brier}</td>
      <td className="num">{logLoss}</td>
    </>
  )
}

/** Historical method comparisons. Rendered under the locked-forecast summary, not in place of it. */
export function HistoricalBacktests({ sport }: { sport?: ForecastSport }) {
  const showCricket = sport !== 'chess'
  const showChess = sport !== 'cricket'
  return (
    <div className="forecast-backtests" id="historical-backtests">
      <h3 id="historical-backtests-heading">Historical backtests</h3>
      <p className="forecast-backtest-banner">
        Not the locked forecasts in the tables above. These studies were not adopted, and they did not change a locked
        probability.
      </p>
      <div className="prose">
        <h4>How the backtest is done</h4>
        <p>
          This is a time-based backtest. The model is fit on earlier matches only, then scored on later matches it did
          not see. A match in the held-out window is never used to fit the model that is scored on it.
        </p>
        {sport === 'cricket' ? (
          <p>
            Two cricket studies are below. Each has its own training dates, its own held-out dates and its own baseline.
            They were not scored on the same matches. Cricket percentages are two-way, a win for one side or the other.
          </p>
        ) : sport === 'chess' ? (
          <p>
            The chess study below is scored on three outcomes, White win, draw or Black win. A chess percentage is not
            the same kind of hit rate as a two-way cricket table.
          </p>
        ) : (
          <p>
            Three studies are below. Each has its own training dates, its own held-out dates and its own baseline. They
            were not scored on the same matches. Cricket percentages are two-way, a win for one side or the other. Chess
            is further down and is scored on three outcomes, so a chess percentage is not the same kind of hit rate.
          </p>
        )}
      </div>
      <div className="scroll-x">
        <table className="stat-table">
          <caption>
            Training dates and held-out dates. Each row is its own time-based backtest, not one combined sample.
          </caption>
          <thead>
            <tr>
              <th scope="col">Study</th>
              <th scope="col">Training</th>
              <th scope="col">Held-out</th>
            </tr>
          </thead>
          <tbody>
            {showCricket ? (
              <>
                <tr>
                  <th scope="row">Teaching comparison</th>
                  <td>
                    {TEACHING_SPLIT.trainFrom} to {TEACHING_SPLIT.trainTo} ({TEACHING_SPLIT.trainN} decisive matches).
                    Cut-off {TEACHING_SPLIT.cutoff}.
                  </td>
                  <td>
                    {TEACHING_SPLIT.testFrom} to {TEACHING_SPLIT.testTo} ({TEACHING_SPLIT.testN})
                  </td>
                </tr>
                <tr>
                  <th scope="row">Cricket home and calibration</th>
                  <td>
                    {EXPERIMENT_SPLIT.trainFrom} to {EXPERIMENT_SPLIT.trainTo} ({EXPERIMENT_SPLIT.trainN} scoreable matches)
                  </td>
                  <td>
                    {EXPERIMENT_SPLIT.testFrom} to {EXPERIMENT_SPLIT.testTo} ({EXPERIMENT_SPLIT.testN})
                  </td>
                </tr>
              </>
            ) : null}
            {showChess ? (
              <tr>
                <th scope="row">Chess 0.3.0-draft</th>
                <td>
                  Occupied dates {CHESS_SPLIT.trainOccupiedFrom} to {CHESS_SPLIT.trainOccupiedTo}. Calendar cut: games on
                  or before {CHESS_SPLIT.calendarTrainThrough}.
                </td>
                <td>
                  Occupied dates {CHESS_SPLIT.heldOutOccupiedFrom} to {CHESS_SPLIT.heldOutOccupiedTo} ({CHESS_SPLIT.heldOutN}{' '}
                  games). Calendar cut: games on or after {CHESS_SPLIT.calendarHeldOutFrom}.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="prose" id="how-the-model-learns">
        <h4>How the model learns</h4>
        <p>
          When the nightly job runs, it refreshes Cricsheet results and reads finished classical Lichess broadcasts from
          the last 14 days, where both players are at 2500 or above. It rebuilds the Elo-style ratings from results dated
          before each match, locks a forecast only if the start is still ahead, and scores a finished match once. That
          rating update is part of the run. Nobody enters a new rating by hand.
        </p>
        <p>
          It then tries 27 settings: K of 16, 24 or 32, a half-life of 4, 6 or 9 months, and a recent weight of 0.8, 1 or
          1.25. Those settings are scored on the earlier training dates. The winner is promoted only when the later
          held-out log loss improves by at least 0.01, on at least two held-out matches. Otherwise the current version
          stays. A step such as 0.2.0-draft to 0.2.1-draft does not edit a forecast that is already locked. Cricket and
          chess both go through this check.
        </p>
        <p>
          This is not fine-tuning a pre-trained model. Ratings are built from scratch from public results, and then a few
          settings are tuned.
        </p>
        <p>
          Home advantage, a calibration step, and a switch to logistic regression are not in that search. They stay
          experiments until someone decides to adopt one.
          {showCricket
            ? ' The logistic table below is a separate lesson, written in Python with scikit-learn LogisticRegression. It is not this job.'
            : ' A logistic lesson written in Python with scikit-learn LogisticRegression is a separate study. It is not this job.'}
        </p>
        <p>
          The rating model and this search are TypeScript in this repository. They are not a third-party AI model and
          they do not call a paid forecast API. {PROMOTED_VERSION_RECORD}
        </p>
      </div>

      {showCricket ? (
      <div className="prose">
        <h4>Technical summary</h4>
        <p>
          The live cricket champion is Glicko-2, version cricket-0.3.0-draft. The Elo study below is cricket 0.2.0-draft, not logistic regression. A change is scored on a
          time-based split, with every test match later than every training match. On a teaching test of{' '}
          {TEACHING_SPLIT.testN} decisive matches, from {TEACHING_SPLIT.testFrom} to {TEACHING_SPLIT.testTo}, a logistic
          regression that added a home flag to the rating gap improved log loss a little, from {TEACHING_SCORES[0].logLoss}{' '}
          to {TEACHING_SCORES[1].logLoss}. Platt scaling did not help, because that Elo was already close to calibrated
          (slope about {TEACHING_PLATT.slope}, intercept about {TEACHING_PLATT.intercept}). In a separate experiment on
          the published 0.2.0-draft model, home plus a calibration temperature was the best variant, but the held-out
          log-loss gain was {EXPERIMENT_SPLIT.adoptedGain} on {EXPERIMENT_SPLIT.testN} matches, under the{' '}
          {EXPERIMENT_SPLIT.adoptionBar} adoption rule, so it was not adopted.
        </p>
        <p>
          That teaching Elo is a simplified rating-only model. It is not a bit-for-bit replay of the live engine, and its{' '}
          {TEACHING_SPLIT.testN} matches are not the {EXPERIMENT_SPLIT.testN} matches in the 0.2.0-draft experiment. Brier
          in the teaching table is the one-event score, where a coin flip is 0.2500. Brier in the cricket experiment, and
          the Brier stored on locked rows, is the two-way score, where a coin flip is 0.5. The two Brier numbers are not
          interchangeable.
          {showChess ? ' Chess, below, is a third study and uses three outcomes.' : ''} These are model probabilities
          only.
        </p>
      </div>
      ) : null}

      {showCricket ? (
      <>
      <h4>Teaching comparison: simplified Elo and logistic regression</h4>
      <div className="prose">
        <p>
          Baseline: a simplified walk-forward Elo that uses the rating only. Training is every decisive match from{' '}
          {TEACHING_SPLIT.trainFrom} to {TEACHING_SPLIT.trainTo} ({TEACHING_SPLIT.trainN}). The cut-off is{' '}
          {TEACHING_SPLIT.cutoff}. There was no decisive match on 30 or 31 December 2025, so the last training match is{' '}
          {TEACHING_SPLIT.trainTo} and the first test match is {TEACHING_SPLIT.testFrom}. The held-out test set is{' '}
          {TEACHING_SPLIT.testFrom} to {TEACHING_SPLIT.testTo} ({TEACHING_SPLIT.testN} decisive matches). Lower log loss
          and lower one-event Brier are better.
        </p>
        <p>
          The saved results for this comparison are not split by format. There is no Test, ODI or T20I breakdown here.
        </p>
        <p>{TEACHING_ENGINE_NOTE}</p>
      </div>
      <div className="scroll-x">
        <table className="stat-table">
          <caption>
            Teaching comparison, time-based split. Held-out decisive matches {TEACHING_SPLIT.testFrom} to{' '}
            {TEACHING_SPLIT.testTo}, n={TEACHING_SPLIT.testN}. Baseline: simplified Elo, rating only, not the live
            engine. One-event Brier (a coin flip is 0.2500). Not split by format.
          </caption>
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col" className="num">
                n
              </th>
              <th scope="col" className="num">
                <ScoreMetricHeading metric="logLoss" label="Log loss" />
              </th>
              <th scope="col" className="num">
                <ScoreMetricHeading metric="brier" label="One-event Brier" />
              </th>
              <th scope="col" className="num">
                Picked the winner
              </th>
            </tr>
          </thead>
          <tbody>
            {TEACHING_SCORES.map((row) => (
              <tr key={row.model}>
                <th scope="row">{row.best ? <strong>{row.model}</strong> : row.model}</th>
                <td className="num">{row.n}</td>
                <td className="num">{row.logLoss}</td>
                <td className="num">{row.brier}</td>
                <td className="num">{row.picked}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="meta">
        The bold row has the lowest log loss on this test. It was a lesson comparison and was not deployed. On the
        training window the same two features stayed close: Elo log loss {TEACHING_TRAIN_LOG_LOSS.elo}, logistic log loss{' '}
        {TEACHING_TRAIN_LOG_LOSS.logistic}, on {TEACHING_TRAIN_LOG_LOSS.n} matches.
      </p>

      <h4>Experiment: format home and temperature on cricket 0.2.0-draft</h4>
      <div className="prose">
        <p>
          A different sample and a different baseline. This starts from published cricket 0.2.0-draft, with K 24, a
          six-month half-life and recent weight 1, and with no home term. Home adds a separate home offset for each
          format. Calib applies a temperature to the probability for each format: below 1 is bolder, above 1 is more
          conservative, and 1 leaves the probability unchanged. Both fits the home offsets first, then the temperatures.
          Drawn Tests are stored and not scored.
        </p>
        <p>
          Parameters were fit only on earlier matches, from {EXPERIMENT_SPLIT.trainFrom} to {EXPERIMENT_SPLIT.trainTo}{' '}
          ({EXPERIMENT_SPLIT.trainN} scoreable matches). They were not fit on the held-out window. The official held-out
          set is {EXPERIMENT_SPLIT.testFrom} to {EXPERIMENT_SPLIT.testTo}, {EXPERIMENT_SPLIT.testN} scoreable matches.
          Lower log loss and lower two-way Brier are better. This two-way Brier is the definition stored on locked rows.
          It is not the one-event Brier in the teaching table.
        </p>
      </div>
      <div className="scroll-x">
        <table className="stat-table">
          <caption>
            Experiment on cricket 0.2.0-draft. Official held-out scoreable matches {EXPERIMENT_SPLIT.testFrom} to{' '}
            {EXPERIMENT_SPLIT.testTo}, n={EXPERIMENT_SPLIT.testN}. Baseline: 0.2.0-draft unchanged. Two-way Brier (a coin
            flip is 0.5).
          </caption>
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col" className="num">
                n
              </th>
              <th scope="col" className="num">
                Accuracy
              </th>
              <th scope="col" className="num">
                <ScoreMetricHeading metric="brier" label="Two-way Brier" />
              </th>
              <th scope="col" className="num">
                <ScoreMetricHeading metric="logLoss" label="Log loss" />
              </th>
              <th scope="col" className="num">
                Log-loss gain vs 0.2.0-draft
              </th>
            </tr>
          </thead>
          <tbody>
            {EXPERIMENT_SCORES.map((row) => (
              <tr key={row.model}>
                <th scope="row">{row.best ? <strong>{row.model}</strong> : row.model}</th>
                <td className="num">{row.n}</td>
                <td className="num">{row.accuracy}</td>
                <td className="num">{row.brier}</td>
                <td className="num">{row.logLoss}</td>
                <td className="num">{row.gain}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="meta">
        Both has the lowest log loss in this experiment. The gain is {EXPERIMENT_SPLIT.adoptedGain}, under the{' '}
        {EXPERIMENT_SPLIT.adoptionBar} rule, so it was not adopted. The live model stays 0.2.0-draft. Training-window log
        loss moved from {EXPERIMENT_TRAIN_LOG_LOSS.baseline} to {EXPERIMENT_TRAIN_LOG_LOSS.both} for Both, a similar gap.
      </p>

      <h4 id="backtest-by-format">Accuracy by format</h4>
      <div className="prose">
        <p>
          Accuracy here is the saved rate, shown as a percentage, so the formats can be compared. A higher percentage
          means the favourite was right more often. The sample size stays in the column heading. T20Is are{' '}
          {EXPERIMENT_FORMATS[2].n} of {EXPERIMENT_SPLIT.testN}, so they dominate the headline. Tests are{' '}
          {EXPERIMENT_FORMATS[0].n} matches, a small sample.
        </p>
      </div>
      <div className="scroll-x">
        <table className="stat-table">
          <caption>
            Same cricket experiment, by format. Test n={EXPERIMENT_FORMATS[0].n}, ODI n={EXPERIMENT_FORMATS[1].n}, T20I n={EXPERIMENT_FORMATS[2].n}. These are the {EXPERIMENT_SPLIT.testN} held-out matches above, not a third sample.
            Accuracy is the saved figure as a percentage. Brier is two-way.
          </caption>
          <thead>
            <tr>
              <th scope="col" rowSpan={2}>
                Model
              </th>
              {EXPERIMENT_FORMATS.map((format) => (
                <th key={format.id} scope="colgroup" colSpan={3}>
                  {format.label} (n={format.n})
                </th>
              ))}
            </tr>
            <tr>
              {EXPERIMENT_FORMATS.map((format) => (
                <Fragment key={format.id}>
                  <th scope="col" className="num">
                    Accuracy
                  </th>
                  <th scope="col" className="num">
                    <ScoreMetricHeading metric="brier" label="Two-way Brier" />
                  </th>
                  <th scope="col" className="num">
                    <ScoreMetricHeading metric="logLoss" label="Log loss" />
                  </th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {EXPERIMENT_BY_FORMAT.map((row) => (
              <tr key={row.model}>
                <th scope="row">{row.best ? <strong>{row.model}</strong> : row.model}</th>
                <ScoreCells {...row.test} />
                <ScoreCells {...row.odi} />
                <ScoreCells {...row.t20i} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </>
      ) : null}

      {showChess ? (
      <>
      <h4 id="backtest-chess">Chess, date-corrected held-out</h4>
      <div className="prose">
        <p>
          This block is chess, not cricket. Chess is scored on three outcomes: White win, draw, or Black win. A
          percentage here is how often the highest of those three probabilities was the result. It is not the same kind
          of hit rate as a two-way cricket table.
        </p>
        <p>
          The live chess champion is Glicko-2, version chess-0.4.0-draft. The study below is the retired Elo model chess 0.3.0-draft. It was fit on earlier games only. Training occupied dates run from{' '}
          {CHESS_SPLIT.trainOccupiedFrom} to {CHESS_SPLIT.trainOccupiedTo}. The calendar cut is training on or before{' '}
          {CHESS_SPLIT.calendarTrainThrough}, and held-out on or after {CHESS_SPLIT.calendarHeldOutFrom}. No game falls
          on those two cut days, so the held-out games that were actually played run from {CHESS_SPLIT.heldOutOccupiedFrom} to{' '}
          {CHESS_SPLIT.heldOutOccupiedTo} ({CHESS_SPLIT.heldOutN} games). Lower log loss is better.
        </p>
        <p>
          Engine accuracy is {accuracyPercent(CHESS_HELD_OUT[0].accuracy)} (saved figure {CHESS_HELD_OUT[0].accuracy}), the
          same hit rate as the draw-rate baseline. The engine log loss is lower, {CHESS_HELD_OUT[0].logLoss} against{' '}
          {CHESS_HELD_OUT[1].logLoss}. The three-way coin has no single favourite, so it has no hit rate in this table. Its
          log loss is {CHESS_HELD_OUT[2].logLoss}. This backtest did not change the live chess model.
        </p>
      </div>
      <div className="scroll-x">
        <table className="stat-table">
          <caption>
            Chess 0.3.0-draft, time-based held-out, n={CHESS_SPLIT.heldOutN}. Three outcomes: White win, draw, Black
            win. Occupied held-out dates {CHESS_SPLIT.heldOutOccupiedFrom} to {CHESS_SPLIT.heldOutOccupiedTo}. Not a
            cricket sample. Accuracy is the saved figure as a percentage.
          </caption>
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col" className="num">
                n
              </th>
              <th scope="col" className="num">
                Accuracy
              </th>
              <th scope="col" className="num">
                <ScoreMetricHeading metric="logLoss" label="Log loss" />
              </th>
            </tr>
          </thead>
          <tbody>
            {CHESS_HELD_OUT.map((row) => (
              <tr key={row.model}>
                <th scope="row">{row.model}</th>
                <td className="num">{row.n}</td>
                <td className="num">{row.accuracy ? accuracyPercent(row.accuracy) : '—'}</td>
                <td className="num">{row.logLoss}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </>
      ) : null}
    </div>
  )
}
