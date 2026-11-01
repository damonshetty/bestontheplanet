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

export function RatingChart({
  points,
}: {
  points: { asOf: string; elo: number | null; score: number | null; rank: number | null }[]
}) {
  const series = points.filter((point): point is { asOf: string; elo: number; score: number | null; rank: number | null } => point.elo != null)
  if (series.length === 0) {
    return <p className="empty">No stored rating on a snapshot yet.</p>
  }
  const values = series.map((point) => point.elo)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 40
  const low = min - span * 0.15
  const high = max + span * 0.15
  const width = 640
  const height = 188
  const padL = 46
  const padR = 12
  const padT = 16
  const padB = 32
  const coords = series.map((point, index) => {
    const x =
      series.length === 1
        ? padL + (width - padL - padR) / 2
        : padL + (index / (series.length - 1)) * (width - padL - padR)
    const y = padT + (1 - (point.elo - low) / (high - low)) * (height - padT - padB)
    return { x, y, point }
  })
  const d = coords.map((coord, index) => `${index === 0 ? 'M' : 'L'} ${coord.x.toFixed(1)} ${coord.y.toFixed(1)}`).join(' ')
  const floor = height - padB
  const area = `${d} L ${coords[coords.length - 1].x.toFixed(1)} ${floor} L ${coords[0].x.toFixed(1)} ${floor} Z`
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <line x1={padL} y1={padT} x2={padL} y2={height - padB} className="chart-axis" />
        <line x1={padL} y1={height - padB} x2={width - padR} y2={height - padB} className="chart-axis" />
        <text x={padL - 8} y={padT + 4} className="chart-label" textAnchor="end">
          {Math.round(high)}
        </text>
        <text x={padL - 8} y={height - padB} className="chart-label" textAnchor="end">
          {Math.round(low)}
        </text>
        <path d={area} className="chart-fill" />
        <path d={d} className="chart-line" pathLength={1} />
        {coords.map((coord) => (
          <g key={coord.point.asOf}>
            <circle cx={coord.x} cy={coord.y} r="4" className="chart-dot" />
            <text x={coord.x} y={height - 10} className="chart-label" textAnchor="middle">
              {formatShortUk(coord.point.asOf)}
            </text>
          </g>
        ))}
      </svg>
      <table className="components">
        <caption>Score and site rating on each stored snapshot</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Site rating</th>
            <th>Form score</th>
            <th>Rank</th>
          </tr>
        </thead>
        <tbody>
          {series.map((point) => (
            <tr key={point.asOf}>
              <td>{point.asOf}</td>
              <td>{point.elo}</td>
              <td>{point.score == null ? '–' : point.score.toFixed(2)}</td>
              <td>{point.rank ?? '–'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <figcaption>
        The line is the in-window site rating, not a career rating. The table lists the form score beside it.
      </figcaption>
    </figure>
  )
}
