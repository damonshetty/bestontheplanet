import { pct } from '@/lib/forecasts/public'
import {
  brierComparisonText,
  confidenceGapText,
  favouriteWinRateText,
  hitRateComparisonText,
  hitRateText,
  logLossComparisonText,
  meanFavouriteText,
  summariseResults,
  summaryNotes,
  type FormatSummary,
  type ResultRow,
} from '@/lib/forecasts/results-table'

/** Format totals for every locked forecast. The table filters do not change this. */
export function ForecastSummary({ rows }: { rows: readonly ResultRow[] }) {
  const summary = summariseResults(rows)
  const bins = summary.flatMap((row) => row.calibration.map((bin) => ({ row, bin })))
  return (
    <>
      <section className="forecast-section" id="picking-winners" aria-labelledby="picking-winners-heading">
        <h2 id="picking-winners-heading">Picking winners</h2>
        <div className="prose">
          <p>
            A hit is a scored match whose favourite won. A coin pick is right about half the time, so the hit rate is set
            against 50%.
          </p>
          <p>
            These figures count every locked forecast. The filters on the table do not change them. A drawn Test is not
            scored, because this model has no draw term, so draws stay out of the hit rate.
          </p>
        </div>
        <div className="scroll-x">
          <table className="stat-table forecast-summary-table">
            <caption>Hit rate by format, against a coin pick of 50%. All locked forecasts, not the filtered rows.</caption>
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
                <th scope="col">Against a coin pick</th>
                <th scope="col">Notes</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{formatName(row)}</th>
                  <td className="num">{row.scored.toLocaleString('en-GB')}</td>
                  <td className="num">{row.hits.toLocaleString('en-GB')}</td>
                  <td className="num">{hitRateText(row)}</td>
                  <td>{hitRateComparisonText(row)}</td>
                  <td>{summaryNotes(row) || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="forecast-section" id="confidence" aria-labelledby="confidence-heading">
        <h2 id="confidence-heading">How good the confidence was</h2>
        <div className="prose">
          <p>
            A model can pick more winners than a coin and still score worse on log loss when it is overconfident. The
            average probability it put on the favourite is set next to how often that favourite won. Log loss is compared
            with ln 2, and Brier with 0.5. Those are the scores of a two-way coin. Lower is better for both.
          </p>
          <p>A positive gap means the model stated a higher chance than the favourite’s win rate.</p>
        </div>
        <div className="scroll-x">
          <table className="stat-table forecast-summary-table">
            <caption>
              Confidence on the same scored matches. A positive gap means the stated chance was higher than the win rate.
            </caption>
            <thead>
              <tr>
                <th scope="col">Format</th>
                <th scope="col" className="num">
                  Matches scored
                </th>
                <th scope="col" className="num">
                  Said on average
                </th>
                <th scope="col" className="num">
                  Favourite won
                </th>
                <th scope="col">
                  Gap
                  <span className="forecast-hint">Said minus won</span>
                </th>
                <th scope="col">Log loss against a coin flip</th>
                <th scope="col">Brier against a coin flip</th>
                <th scope="col">Notes</th>
              </tr>
            </thead>
            <tbody>
              {summary.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{formatName(row)}</th>
                  <td className="num">{row.scored.toLocaleString('en-GB')}</td>
                  <td className="num">{meanFavouriteText(row)}</td>
                  <td className="num">{favouriteWinRateText(row)}</td>
                  <td>{confidenceGapText(row)}</td>
                  <td>{logLossComparisonText(row)}</td>
                  <td>{brierComparisonText(row)}</td>
                  <td>{summaryNotes(row) || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h3>Calibration bins</h3>
        <div className="prose">
          <p>
            Each bin is the favourite’s locked probability. We said is the average in the bin. It happened is how often
            that favourite won. Empty bins are left out.
          </p>
        </div>
        {bins.length === 0 ? (
          <p>No scored forecast has a favourite probability to put in a bin.</p>
        ) : (
          <div className="scroll-x">
            <table className="stat-table forecast-summary-table">
              <caption>Predicted probability against what happened, with the number of forecasts in each bin.</caption>
              <thead>
                <tr>
                  <th scope="col">Format</th>
                  <th scope="col">Predicted probability</th>
                  <th scope="col" className="num">
                    Forecasts
                  </th>
                  <th scope="col" className="num">
                    We said
                  </th>
                  <th scope="col" className="num">
                    It happened
                  </th>
                </tr>
              </thead>
              <tbody>
                {bins.map(({ row, bin }) => (
                  <tr key={`${row.id}-${bin.label}`}>
                    <th scope="row">
                      {row.label}
                      {row.smallSample ? <div className="meta">n={row.scored}, small sample</div> : null}
                    </th>
                    <td>{bin.label}</td>
                    <td className="num">{bin.count.toLocaleString('en-GB')}</td>
                    <td className="num">{pct(bin.meanPredicted)}</td>
                    <td className="num">{pct(bin.observed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}

function formatName(row: FormatSummary) {
  return row.id === 'all' ? <strong>{row.label}</strong> : row.label
}
