import { cumulativeAccuracy, calibrationPoints, type AccuracyPoint, type CalibrationPoint } from '@/lib/charts/accuracy'
import { formatShortUk } from '@/lib/format'

export function AccuracyChart({ rows }: { rows: { date: string; label: string; correct: boolean }[] }) {
  const series = cumulativeAccuracy(rows)
  if (series.length === 0) return <p className="empty">No evaluated forecast to plot.</p>
  return (
    <figure className="chart">
      <AccuracySvg series={series} />
      <figcaption>Running share of forecasts whose single favourite happened, oldest first. A tie for favourite is not a hit.</figcaption>
      <table className="sr-only">
        <caption>Running accuracy</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Fixture</th>
            <th>Hit</th>
            <th>Running accuracy</th>
          </tr>
        </thead>
        <tbody>
          {series.map((point) => (
            <tr key={`${point.date}-${point.label}`}>
              <td>{point.date}</td>
              <td>{point.label}</td>
              <td>{point.correct ? 'Yes' : 'No'}</td>
              <td>{(point.cumulative * 100).toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

function AccuracySvg({ series }: { series: AccuracyPoint[] }) {
  const width = 640
  const height = 220
  const padL = 44
  const padR = 12
  const padT = 16
  const padB = 28
  const coords = series.map((point, index) => {
    const x = series.length === 1 ? (padL + width - padR) / 2 : padL + (index / (series.length - 1)) * (width - padL - padR)
    const y = padT + (1 - point.cumulative) * (height - padT - padB)
    return { x, y, point }
  })
  const d = coords.map((coord, index) => `${index === 0 ? 'M' : 'L'} ${coord.x.toFixed(1)} ${coord.y.toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label="Running prediction accuracy">
      <line x1={padL} y1={padT} x2={padL} y2={height - padB} className="chart-axis" />
      <line x1={padL} y1={height - padB} x2={width - padR} y2={height - padB} className="chart-axis" />
      <text x={8} y={padT + 8} className="chart-label">
        100%
      </text>
      <text x={16} y={height - padB} className="chart-label">
        0%
      </text>
      <path d={d} fill="none" stroke="#f0c14d" strokeWidth={3} />
      {coords.map((coord) => (
        <circle key={`${coord.point.date}-${coord.point.label}`} cx={coord.x} cy={coord.y} r={4} fill={coord.point.correct ? '#b6f3cf' : '#ffb8aa'} />
      ))}
      {coords.length > 0 ? (
        <text x={coords[0].x} y={height - 8} className="chart-label">
          {formatShortUk(series[0].date)}
        </text>
      ) : null}
      {coords.length > 1 ? (
        <text x={coords[coords.length - 1].x} y={height - 8} className="chart-label" textAnchor="end">
          {formatShortUk(series[series.length - 1].date)}
        </text>
      ) : null}
    </svg>
  )
}

export function CalibrationChart({ buckets }: { buckets: Parameters<typeof calibrationPoints>[0] }) {
  const points = calibrationPoints(buckets)
  if (points.length === 0) return <p className="empty">No calibration bin has a forecast yet.</p>
  return (
    <figure className="chart">
      <CalibrationSvg points={points} />
      <figcaption>Each dot is a bin of the favourite’s probability. A calibrated bin sits on the diagonal. Dot size follows how many forecasts fell in the bin.</figcaption>
    </figure>
  )
}

function CalibrationSvg({ points }: { points: CalibrationPoint[] }) {
  const width = 640
  const height = 280
  const pad = 40
  const plot = width - pad * 2
  const xOf = (value: number) => pad + value * plot
  const yOf = (value: number) => pad + (1 - value) * (height - pad * 2)
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label="Calibration of the favourite probability">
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
        Hit
      </text>
      {points.map((point) => (
        <g key={point.label}>
          <circle cx={xOf(point.predicted)} cy={yOf(point.observed)} r={6 + Math.min(10, point.count)} fill="#f0c14d" fillOpacity={0.85} />
          <text x={xOf(point.predicted) + 10} y={yOf(point.observed)} className="chart-label">
            {point.label} n={point.count}
          </text>
        </g>
      ))}
    </svg>
  )
}
