import { fixed, pct } from '@/lib/forecasts/public'

export type ReliabilityBin = {
  label: string
  count: number
  meanPredicted: number | null
  observed: number | null
}

/**
 * Reliability diagram with a data table in the same figure.
 * The picture is not the only way to read the bins.
 */
export function ReliabilityDiagram({
  id,
  title,
  caption,
  bins,
  sentences,
}: {
  id: string
  title: string
  caption: string
  bins: ReliabilityBin[]
  sentences: string[]
}) {
  const points = bins.flatMap((bin) => {
    if (bin.count === 0 || bin.meanPredicted == null || bin.observed == null) return []
    return [{ ...bin, predicted: bin.meanPredicted, observed: bin.observed }]
  })
  const titleId = `${id}-title`
  const tableId = `${id}-table`
  return (
    <figure className="chart">
      {points.length === 0 ? (
        <p className="empty">No calibration bin has a forecast yet.</p>
      ) : (
        <ReliabilitySvg titleId={titleId} title={title} tableId={tableId} points={points} />
      )}
      <figcaption>
        {caption} {sentences.join(' ')}
      </figcaption>
      <div className="scroll-x">
        <table className="stat-table forecast-summary-table" id={tableId}>
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">Favourite probability</th>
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
            {bins.map((bin) => (
              <tr key={bin.label}>
                <th scope="row">{bin.label}</th>
                <td className="num">{bin.count.toLocaleString('en-GB')}</td>
                <td className="num">{pct(bin.meanPredicted)}</td>
                <td className="num">{pct(bin.observed)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  )
}

function ReliabilitySvg({
  titleId,
  title,
  tableId,
  points,
}: {
  titleId: string
  title: string
  tableId: string
  points: { label: string; predicted: number; observed: number; count: number }[]
}) {
  const width = 640
  const height = 280
  const pad = 44
  const plot = width - pad * 2
  const xOf = (value: number) => pad + value * plot
  const yOf = (value: number) => pad + (1 - value) * (height - pad * 2)
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={titleId} aria-describedby={tableId}>
      <title id={titleId}>{title}</title>
      <line x1={pad} y1={yOf(0)} x2={xOf(1)} y2={yOf(0)} className="chart-axis" />
      <line x1={pad} y1={yOf(0)} x2={pad} y2={yOf(1)} className="chart-axis" />
      <line x1={xOf(0)} y1={yOf(0)} x2={xOf(1)} y2={yOf(1)} stroke="#cfc4b4" strokeDasharray="4 4" />
      <text x={pad} y={height - 12} className="chart-label">
        0
      </text>
      <text x={xOf(1)} y={height - 12} className="chart-label" textAnchor="end">
        Predicted
      </text>
      <text x={8} y={yOf(1)} className="chart-label">
        Happened
      </text>
      {points.map((point) => (
        <g key={point.label}>
          <circle cx={xOf(point.predicted)} cy={yOf(point.observed)} r={6 + Math.min(10, Math.sqrt(point.count))} fill="#f0c14d" fillOpacity={0.9} />
          <text x={xOf(point.predicted) + 12} y={yOf(point.observed)} className="chart-label">
            {point.label} n={point.count}
          </text>
        </g>
      ))}
    </svg>
  )
}

export function bandText(band: string): string {
  if (band === 'stable') return 'No significant shift'
  if (band === 'moderate') return 'Moderate shift'
  if (band === 'shift') return 'Large shift'
  if (band === 'insufficient-data') return 'Insufficient data'
  return 'Not computed'
}

export function psiCell(feature: { band: string; psi: number | null }): string {
  if (feature.band === 'insufficient-data') return 'insufficient data'
  return scoreText(feature.psi)
}

export function scoreText(value: number | null, digits = 3): string {
  return fixed(value, digits)
}
