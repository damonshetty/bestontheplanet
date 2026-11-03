import { dartsAverageSpread, f1QualifyingVersusRace, snookerCenturyRate, type LoggedFigure } from '@/lib/charts/sport'

import { ChartCard } from './chart-card'

export function SportCharts({ slug, rows, demo }: { slug: string; rows: LoggedFigure[]; demo: boolean }) {
  if (slug === 'darts') {
    const spread = dartsAverageSpread(rows)
    if (!spread) return null
    const span = spread.high - spread.low || 1
    return (
      <ChartCard
        title="Three-dart average"
        description="Each mark is a three-dart average stored on a verified result. A missing average is left out."
        demo={demo || spread.points.some((point) => point.isDemo)}
      >
        <svg viewBox="0 0 640 220" width="640" height="220" role="img" aria-label="Spread of stored three-dart averages">
          <line x1="48" y1="180" x2="600" y2="180" className="chart-axis" />
          <text x="48" y="200" className="chart-label">
            {spread.low.toFixed(1)}
          </text>
          <text x="600" y="200" className="chart-label" textAnchor="end">
            {spread.high.toFixed(1)}
          </text>
          {spread.points.map((point, index) => {
            const x = 48 + ((point.average - spread.low) / span) * 552
            const y = 36 + (index % 8) * 16
            return <circle key={`${point.person}-${point.event}`} cx={x} cy={y} r="6" fill="#f0c14d" />
          })}
        </svg>
        <table className="sr-only">
          <caption>Stored three-dart averages</caption>
          <thead>
            <tr>
              <th>Player</th>
              <th>Event</th>
              <th>Average</th>
            </tr>
          </thead>
          <tbody>
            {spread.points.map((point) => (
              <tr key={`${point.person}-${point.date}-${point.event}`}>
                <td>{point.person}</td>
                <td>{point.event}</td>
                <td>{point.average.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ChartCard>
    )
  }

  if (slug === 'snooker') {
    const rates = snookerCenturyRate(rows)
    if (!rates) return null
    return (
      <ChartCard
        title="Century rate"
        description="Centuries divided by frames, using only events that stored both figures."
        demo={demo || rates.some((row) => row.isDemo)}
      >
        <svg viewBox={`0 0 640 ${40 + rates.length * 36}`} width="640" height={40 + rates.length * 36} role="img" aria-label="Century rate by player">
          {rates.map((row, index) => (
            <g key={row.person}>
              <text x="8" y={28 + index * 36} className="chart-label">
                {row.person}
              </text>
              <rect x="180" y={12 + index * 36} width={Math.max(4, row.rate * 400)} height="18" fill="#f0c14d" />
              <text x={188 + Math.max(4, row.rate * 400)} y={26 + index * 36} className="chart-label">
                {(row.rate * 100).toFixed(1)}%
              </text>
            </g>
          ))}
        </svg>
      </ChartCard>
    )
  }

  if (slug === 'formula-1') {
    const pace = f1QualifyingVersusRace(rows)
    if (!pace) return null
    const max = Math.max(...pace.flatMap((point) => [point.qualifying, point.race]), 1)
    const xOf = (place: number) => 80 + ((place - 1) / Math.max(1, max - 1)) * 500
    return (
      <ChartCard
        title="Qualifying and race"
        description="Each line joins a logged qualifying place to that event’s race place. A lower place is further left."
        demo={demo || pace.some((point) => point.isDemo)}
      >
        <svg viewBox="0 0 640 260" width="640" height="260" role="img" aria-label="Qualifying place against race place">
          <text x="80" y="24" className="chart-label">
            Qualifying
          </text>
          <text x="80" y="150" className="chart-label">
            Race
          </text>
          {pace.map((point) => (
            <g key={`${point.person}-${point.event}`}>
              <line x1={xOf(point.qualifying)} y1="48" x2={xOf(point.race)} y2="170" stroke="#8ec8ff" strokeWidth="2" />
              <circle cx={xOf(point.qualifying)} cy="48" r="5" fill="#f0c14d" />
              <circle cx={xOf(point.race)} cy="170" r="5" fill="#b6f3cf" />
            </g>
          ))}
        </svg>
        <table className="sr-only">
          <caption>Qualifying place and race place</caption>
          <thead>
            <tr>
              <th>Driver</th>
              <th>Event</th>
              <th>Qualifying</th>
              <th>Race</th>
            </tr>
          </thead>
          <tbody>
            {pace.map((point) => (
              <tr key={`${point.person}-${point.event}`}>
                <td>{point.person}</td>
                <td>{point.event}</td>
                <td>{point.qualifying}</td>
                <td>{point.race}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ChartCard>
    )
  }

  return null
}
