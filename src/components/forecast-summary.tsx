import { HistoricalBacktests } from '@/components/forecast-backtests'
import { ScoreMetricHeading } from '@/components/score-metric-heading'
import { fixed, pct } from '@/lib/forecasts/public'
import {
  COIN_FLIP_THREE_WAY_BRIER,
  COIN_FLIP_THREE_WAY_LOG_LOSS,
  COIN_FLIP_TWO_WAY_BRIER,
  COIN_FLIP_TWO_WAY_LOG_LOSS,
  calibrationBinLabel,
  confidenceGapText,
  confidenceText,
  hitRateText,
  occupiedCalibrationBins,
  statedProbabilityText,
  summariseResults,
  summaryNotes,
  technicalScoreText,
  winnerComparisonText,
  type ForecastSport,
  type ResultRow,
} from '@/lib/forecasts/results-table'

/** Format totals for every locked forecast. The table filters do not change this. */
export function ForecastSummary({ rows, sport }: { rows: readonly ResultRow[]; sport?: ForecastSport }) {
  const summary = summariseResults(rows, sport)
  const chess = sport === 'chess'
  const lossBaseline = fixed(chess ? COIN_FLIP_THREE_WAY_LOG_LOSS : COIN_FLIP_TWO_WAY_LOG_LOSS)
  const brierBaseline = fixed(chess ? COIN_FLIP_THREE_WAY_BRIER : COIN_FLIP_TWO_WAY_BRIER)
  const coinLabel = chess ? 'three-way coin' : '50/50 forecast'
  return (
    <>
      <section className="forecast-section" id="picking-winners" aria-labelledby="picking-winners-heading">
        <h2 id="picking-winners-heading">Picking winners</h2>
        <div className="prose">
          <p>
            This counts how often the favourite won. The hit rate is that count divided by the matches scored
            {chess
              ? '. Chess is scored on three outcomes, White win, draw or Black win, so a three-way coin has no single favourite'
              : ', set next to a 50/50 guess, which is right about half the time'}
            . It does not say how sure the model was. These figures count every locked forecast on this page. The filters
            on the table below do not change them.
            {chess
              ? ''
              : ' A drawn Test is not scored, because this model has no draw term, so draws are not in the hit rate.'}
          </p>
        </div>
        <div className="scroll-x">
          <table className="stat-table forecast-summary-table">
            <caption>
              {chess
                ? 'Winners picked, all locked chess games. Not the filtered rows.'
                : 'Winners picked, by format and overall. All locked forecasts, not the filtered rows.'}
            </caption>
            <thead>
              <tr>
                <th scope="col">Format</th>
                <th scope="col" className="num">
                  Matches scored
                </th>
                <th scope="col" className="num">
                  Hits
                </th>
                <th scope="col" className="num">
                  Hit rate
                </th>
                <th scope="col">{chess ? 'Winner count' : 'Compared with a 50/50 guess'}</th>
                <th scope="col">Notes</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{row.id === 'all' ? <strong>{row.label}</strong> : row.label}</th>
                  <td className="num">{row.scored.toLocaleString('en-GB')}</td>
                  <td className="num">{row.hits.toLocaleString('en-GB')}</td>
                  <td className="num">{hitRateText(row)}</td>
                  <td className="plain">{winnerComparisonText(row, sport)}</td>
                  <td>{summaryNotes(row) || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="forecast-section" id="confidence" aria-labelledby="confidence-heading">
        <h2 id="confidence-heading">How well-judged the confidence was</h2>
        <div className="prose">
          <p>
            This is a confidence score, separate from the count of winners. It compares the probability the model gave
            the favourite with how often that favourite won. A model can pick the winner more often than a 50/50 guess
            and still be too confident, which can push log loss and Brier above the score of a {coinLabel}. Lower is
            better on both. A {coinLabel} scores {lossBaseline} on log loss and {brierBaseline} on Brier.
            {chess ? '' : ' Drawn Tests stay out of these scores.'} The rows are the same scored matches as Picking
            winners.
          </p>
        </div>
        <div className="scroll-x">
          <table className="stat-table forecast-summary-table">
            <caption>
              {chess ? 'Confidence, all locked chess games.' : 'Confidence by format and overall.'} A positive gap means
              the model said a higher chance than the favourite’s wins. Log loss and Brier are the technical scores. A{' '}
              {coinLabel} scores {lossBaseline} and {brierBaseline}.
            </caption>
            <thead>
              <tr>
                <th scope="col">Format</th>
                <th scope="col" className="num">
                  Said on average
                </th>
                <th scope="col" className="num">
                  Favourite won
                </th>
                <th scope="col">Gap</th>
                <th scope="col">Confidence</th>
                <th scope="col" className="num">
                  <ScoreMetricHeading
                    metric="logLoss"
                    label="Log loss"
                    note={`${chess ? 'Three-way coin' : '50/50'} scores ${lossBaseline}`}
                  />
                </th>
                <th scope="col" className="num">
                  <ScoreMetricHeading
                    metric="brier"
                    label="Brier"
                    note={`${chess ? 'Three-way coin' : '50/50'} scores ${brierBaseline}`}
                  />
                </th>
                <th scope="col">Notes</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{row.id === 'all' ? <strong>{row.label}</strong> : row.label}</th>
                  <td className="num">{statedProbabilityText(row)}</td>
                  <td className="num">{hitRateText(row)}</td>
                  <td>{confidenceGapText(row)}</td>
                  <td className="plain">
                    {confidenceText(row)}
                    {row.scored > 0 ? <span className="stat-note">{technicalScoreText(row)}</span> : null}
                  </td>
                  <td className="num">{fixed(row.logLoss)}</td>
                  <td className="num">{fixed(row.brier)}</td>
                  <td>{summaryNotes(row) || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h3>Calibration bins</h3>
        <div className="prose">
          <p>
            Each bin groups scored matches by the probability given to the favourite. “Said on average” is the mean
            probability inside the bin. “Favourite won” is how often that favourite won. A well-judged bin has those two
            close together. Bins with no forecast are left out.
          </p>
        </div>
        {summary.map((row) => {
          const bins = occupiedCalibrationBins(row)
          if (row.scored === 0) {
            return (
              <p key={row.id} className="meta">
                {row.label}: no scored match, so there are no calibration bins.
              </p>
            )
          }
          return (
            <div className="scroll-x" key={row.id}>
              <table className="stat-table forecast-summary-table">
                <caption>
                  {row.label}: stated probability of the favourite against how often that favourite won.
                  {row.smallSample ? ` n=${row.scored.toLocaleString('en-GB')}, small sample.` : ''}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Favourite’s stated probability</th>
                    <th scope="col" className="num">
                      Matches
                    </th>
                    <th scope="col" className="num">
                      Said on average
                    </th>
                    <th scope="col" className="num">
                      Favourite won
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {bins.map((bin) => (
                    <tr key={bin.label}>
                      <th scope="row">{calibrationBinLabel(bin)}</th>
                      <td className="num">{bin.count.toLocaleString('en-GB')}</td>
                      <td className="num">{pct(bin.meanPredicted)}</td>
                      <td className="num">{pct(bin.observed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        })}
      </section>
      <HistoricalBacktests sport={sport} />
    </>
  )
}
