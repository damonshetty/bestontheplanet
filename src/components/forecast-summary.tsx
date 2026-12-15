import { HistoricalBacktests } from '@/components/forecast-backtests'
import {
  hitRateText,
  logLossComparisonText,
  summariseResults,
  summaryNotes,
  type ResultRow,
} from '@/lib/forecasts/results-table'

/** Format totals for every locked forecast. The table filters do not change this. */
export function ForecastSummary({ rows }: { rows: readonly ResultRow[] }) {
  const summary = summariseResults(rows)
  return (
    <section className="forecast-section" id="result-summary" aria-labelledby="result-summary-heading">
      <h2 id="result-summary-heading">All results</h2>
      <div className="prose">
        <p>
          These figures count every locked forecast. The filters on the table do not change them. A hit is a completed
          match whose favourite won. A drawn Test is not scored, because this model has no draw term, so draws stay out of
          the hit rate and the log loss.
        </p>
        <p>
          Log loss is the average on the scored matches. Lower is better. A coin flip on a two-way match scores ln 2,
          about 0.693.
        </p>
      </div>
      <div className="scroll-x">
        <table className="stat-table forecast-summary-table">
          <caption>Scored forecasts by format. All results, not the filtered rows.</caption>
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
              <th scope="col">Log loss against a coin flip</th>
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
                <td>{logLossComparisonText(row)}</td>
                <td>{summaryNotes(row) || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <HistoricalBacktests />
    </section>
  )
}
