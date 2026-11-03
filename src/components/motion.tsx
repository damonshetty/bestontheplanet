'use client'

import { useEffect, useRef } from 'react'

import { formatShortUk } from '@/lib/format'

export function CountUp({
  value,
  decimals = 0,
  className,
}: {
  value: number
  decimals?: number
  className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const text = value.toFixed(decimals)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) {
      node.textContent = text
      return
    }
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 780)
      const eased = 1 - (1 - t) ** 3
      node.textContent = (value * eased).toFixed(decimals)
      if (t < 1) frame = requestAnimationFrame(tick)
      else node.textContent = text
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [decimals, text, value])
  return (
    <span
      ref={ref}
      className={className}
      style={{ fontVariantNumeric: 'tabular-nums', display: 'inline-block', minWidth: `${text.length}ch` }}
    >
      {text}
    </span>
  )
}

function sparkPath(values: number[]): string {
  const width = 120
  const height = 36
  const pad = 3
  if (values.length === 1) {
    const y = height - pad - values[0] * (height - pad * 2)
    return `M ${pad} ${y.toFixed(1)} L ${width - pad} ${y.toFixed(1)}`
  }
  return values
    .map((value, index) => {
      const x = pad + (index / (values.length - 1)) * (width - pad * 2)
      const y = height - pad - Math.min(1, Math.max(0, value)) * (height - pad * 2)
      return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`
    })
    .join(' ')
}

export function Sparkline({ values }: { values: number[] }) {
  if (values.length === 0) return null
  return (
    <svg className="spark" viewBox="0 0 120 36" aria-hidden="true">
      <path d={sparkPath(values)} className="spark-line" pathLength={1} />
    </svg>
  )
}

type RatingPoint = {
  asOf: string
  elo: number | null
  score: number | null
  rank: number | null
  ratingLow?: number | null
  ratingHigh?: number | null
}

export function RatingChart({ points }: { points: RatingPoint[] }) {
  const series = points.filter((point): point is RatingPoint & { elo: number } => point.elo != null)
  if (series.length === 0) {
    return <p className="empty">No stored rating on a snapshot yet.</p>
  }
  const values = series.flatMap((point) => [point.elo, point.ratingLow ?? point.elo, point.ratingHigh ?? point.elo])
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 40
  const low = min - span * 0.12
  const high = max + span * 0.12
  const width = 640
  const height = 220
  const padL = 52
  const padR = 16
  const padT = 16
  const padB = 32
  const xOf = (index: number) =>
    series.length === 1 ? padL + (width - padL - padR) / 2 : padL + (index / (series.length - 1)) * (width - padL - padR)
  const yOf = (value: number) => padT + (1 - (value - low) / (high - low)) * (height - padT - padB)
  const coords = series.map((point, index) => ({ x: xOf(index), y: yOf(point.elo), point }))
  const d = coords.map((coord, index) => `${index === 0 ? 'M' : 'L'} ${coord.x.toFixed(1)} ${coord.y.toFixed(1)}`).join(' ')
  const banded = series.every((point) => point.ratingLow != null && point.ratingHigh != null) && series.length >= 2
  const band = banded
    ? `M ${series.map((point, index) => `${xOf(index).toFixed(1)} ${yOf(point.ratingHigh ?? point.elo).toFixed(1)}`).join(' L ')} L ${[...series].reverse().map((point, index) => `${xOf(series.length - 1 - index).toFixed(1)} ${yOf(point.ratingLow ?? point.elo).toFixed(1)}`).join(' L ')} Z`
    : null
  const floor = height - padB
  const area = `${d} L ${coords[coords.length - 1].x.toFixed(1)} ${floor} L ${coords[0].x.toFixed(1)} ${floor} Z`
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img" aria-label="Rating with a 95 percent band where one is stored">
        <line x1={padL} y1={padT} x2={padL} y2={height - padB} className="chart-axis" />
        <line x1={padL} y1={height - padB} x2={width - padR} y2={height - padB} className="chart-axis" />
        <text x={padL - 8} y={padT + 4} className="chart-label" textAnchor="end">
          {Math.round(high)}
        </text>
        <text x={padL - 8} y={height - padB} className="chart-label" textAnchor="end">
          {Math.round(low)}
        </text>
        {band ? <path d={band} fill="#f0c14d" fillOpacity={0.22} stroke="none" /> : <path d={area} className="chart-fill" />}
        <path d={d} fill="none" stroke="#f0c14d" strokeWidth={3} />
        {coords.map((coord) => (
          <g key={coord.point.asOf}>
            <circle cx={coord.x} cy={coord.y} r="4" fill="#f0c14d" />
            <text x={coord.x} y={height - 10} className="chart-label" textAnchor="middle">
              {formatShortUk(coord.point.asOf)}
            </text>
          </g>
        ))}
      </svg>
      <table className="sr-only">
        <caption>Site rating and 95% band on each stored snapshot</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Site rating</th>
            <th>Low</th>
            <th>High</th>
            <th>Form score</th>
            <th>Rank</th>
          </tr>
        </thead>
        <tbody>
          {series.map((point) => (
            <tr key={point.asOf}>
              <td>{point.asOf}</td>
              <td>{point.elo}</td>
              <td>{point.ratingLow == null ? 'Not stored' : Math.round(point.ratingLow)}</td>
              <td>{point.ratingHigh == null ? 'Not stored' : Math.round(point.ratingHigh)}</td>
              <td>{point.score == null ? '–' : point.score.toFixed(2)}</td>
              <td>{point.rank ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <figcaption>
        Site rating on each stored snapshot. The shade is the 95% band, rating ± 1.96 deviations, when the snapshot stored one. This is the in-window rating, not a career rating.
      </figcaption>
    </figure>
  )
}
