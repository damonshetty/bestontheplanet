import { Fragment } from 'react'

import {
  EXPERIMENT_BY_FORMAT,
  EXPERIMENT_FORMATS,
  EXPERIMENT_SCORES,
  EXPERIMENT_SPLIT,
  EXPERIMENT_TRAIN_LOG_LOSS,
  TEACHING_PLATT,
  TEACHING_SCORES,
  TEACHING_SPLIT,
  TEACHING_TRAIN_LOG_LOSS,
} from '@/lib/forecasts/historical-backtests'

function ScoreCells({ accuracy, brier, logLoss }: { accuracy: string; brier: string; logLoss: string }) {
  return (
    <>
      <td className="num">{accuracy}</td>
      <td className="num">{brier}</td>
      <td className="num">{logLoss}</td>
    </>
  )
}

/** Historical method comparisons. Rendered under the locked-forecast summary, not in place of it. */
export function HistoricalBacktests() {
  return (
    <div className="forecast-backtests" id="historical-backtests">
      <h3 id="historical-backtests-heading">Historical backtests</h3>
      <p className="forecast-backtest-banner">
        Not the locked forecasts in the table above. These studies were not adopted, and they did not change a locked
        probability.
      </p>
      <div className="prose">
        <h4>Technical summary</h4>
        <p>
          The live cricket model is Elo, version cricket 0.2.0-draft, not logistic regression. A change is scored on a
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
          in the teaching table is the one-event score, where a coin flip is 0.2500. Brier in the experiment, and the
          Brier stored on locked rows, is the two-way score, where a coin flip is 0.5. The two Brier numbers are not
          interchangeable. These are model probabilities only.
        </p>
      </div>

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
      </div>
      <div className="scroll-x">
        <table className="stat-table">
          <caption>
            Teaching comparison, time-based split. Held-out decisive matches {TEACHING_SPLIT.testFrom} to{' '}
            {TEACHING_SPLIT.testTo}, n={TEACHING_SPLIT.testN}. Baseline: simplified Elo, rating only, not the live
            engine. One-event Brier (a coin flip is 0.2500).
          </caption>
          <thead>
            <tr>
              <th scope="col">Model</th>
              <th scope="col" className="num">
                n
              </th>
              <th scope="col" className="num">
                Log loss
              </th>
              <th scope="col" className="num">
                One-event Brier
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
                Two-way Brier
              </th>
              <th scope="col" className="num">
                Log loss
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

      <div className="scroll-x">
        <table className="stat-table">
          <caption>
            Same experiment, by format. Test n={EXPERIMENT_FORMATS[0].n}, ODI n={EXPERIMENT_FORMATS[1].n}, T20I n={EXPERIMENT_FORMATS[2].n}. These are the {EXPERIMENT_SPLIT.testN} held-out matches above, not a third sample.
            T20Is are {EXPERIMENT_FORMATS[2].n} of {EXPERIMENT_SPLIT.testN}, so they dominate the headline. Tests are{' '}
            {EXPERIMENT_FORMATS[0].n} matches. Brier is two-way.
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
                    Two-way Brier
                  </th>
                  <th scope="col" className="num">
                    Log loss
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
    </div>
  )
}
