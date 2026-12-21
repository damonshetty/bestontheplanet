import { ScoreMetricHeading } from '@/components/score-metric-heading'
import { count, fixed } from '@/lib/forecasts/public'

export type ScoreRow = { label: string; counted: number; accuracy: number | null; brier: number | null; logLoss: number | null; strong?: boolean }

/** Accuracy, Brier and log loss rows, copied from a stored report. */
export function ScoreTable({ caption, rows }: { caption: string; rows: ScoreRow[] }) {
  return (
    <div className="scroll-x">
      <table className="stat-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Model or baseline</th>
            <th scope="col" className="num">
              n
            </th>
            <th scope="col" className="num">
              Accuracy
            </th>
            <th scope="col" className="num">
              <ScoreMetricHeading metric="brier" label="Brier" />
            </th>
            <th scope="col" className="num">
              <ScoreMetricHeading metric="logLoss" label="Log loss" />
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.strong ? <strong>{row.label}</strong> : row.label}</th>
              <td className="num">{count(row.counted)}</td>
              <td className="num">{fixed(row.accuracy)}</td>
              <td className="num">{fixed(row.brier)}</td>
              <td className="num">{fixed(row.logLoss)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
