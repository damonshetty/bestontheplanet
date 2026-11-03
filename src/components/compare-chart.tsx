import { buildOverlay } from '@/lib/compare/chart'
import type { HistoryPoint } from '@/lib/data'
import { formatShortUk } from '@/lib/format'

export type CompareSeries = {
  key: string
  name: string
  stroke: string
  dash: string
  points: HistoryPoint[]
}

export function CompareChart({ series }: { series: CompareSeries[] }) {
  const overlay = buildOverlay(series.map((entry) => ({ key: entry.key, points: entry.points })))
  if (!overlay) return <p className="empty">No stored rating on a snapshot yet.</p>
  const strokeOf = new Map(series.map((entry) => [entry.key, entry.stroke]))
  const dashOf = new Map(series.map((entry) => [entry.key, entry.dash]))
  const floor = overlay.height - overlay.padB
  return (
    <figure className="chart compare-chart">
      <svg viewBox={`0 0 ${overlay.width} ${overlay.height}`} role="img" aria-labelledby="compare-chart-title">
        <title id="compare-chart-title">Overlaid rating history for the selected players</title>
        <line x1={overlay.padL} y1={overlay.padT} x2={overlay.padL} y2={floor} className="chart-axis" />
        <line x1={overlay.padL} y1={floor} x2={overlay.width - overlay.padR} y2={floor} className="chart-axis" />
        <text x={overlay.padL - 8} y={overlay.padT + 4} className="chart-label" textAnchor="end">
          {Math.round(overlay.high)}
        </text>
        <text x={overlay.padL - 8} y={floor} className="chart-label" textAnchor="end">
          {Math.round(overlay.low)}
        </text>
        {overlay.bands.map((band) => (
          <path key={band.key} d={band.d} fill={strokeOf.get(band.key.split('#')[0]) ?? 'transparent'} fillOpacity={0.22} stroke="none" />
        ))}
        {overlay.lines.map((line) => (
          <path
            key={line.key}
            d={line.d}
            fill="none"
            stroke={strokeOf.get(line.key)}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={dashOf.get(line.key) || undefined}
          />
        ))}
        {overlay.labels.map((label) => (
          <text key={label.date} x={label.x} y={overlay.height - 12} className="chart-label" textAnchor="middle">
            {formatShortUk(label.date)}
          </text>
        ))}
      </svg>
      <ul className="compare-legend">
        {series.map((entry) => (
          <li key={entry.key} style={{ color: entry.stroke }}>
            <svg width="42" height="10" aria-hidden="true">
              <line x1="0" y1="5" x2="42" y2="5" stroke={entry.stroke} strokeWidth="3" strokeDasharray={entry.dash || undefined} />
            </svg>
            {entry.name}
          </li>
        ))}
      </ul>
      <figcaption>Site rating on each stored snapshot. The shade is the 95% band when a deviation is stored. The line pattern repeats the colour.</figcaption>
      <table className="sr-only">
        <caption>Rating and 95% band by date</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            {series.map((entry) => (
              <th key={entry.key} scope="col">
                {entry.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {overlay.dates.map((date) => (
            <tr key={date}>
              <th scope="row">{formatShortUk(date)}</th>
              {series.map((entry) => {
                const point = [...entry.points].reverse().find((item) => item.asOf === date)
                const band =
                  point?.ratingLow != null && point.ratingHigh != null
                    ? `, band ${Math.round(point.ratingLow)} to ${Math.round(point.ratingHigh)}`
                    : ''
                return <td key={entry.key}>{point?.elo == null ? 'Not stored' : `${Math.round(point.elo)}${band}`}</td>
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
