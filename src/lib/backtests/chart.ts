import type { CalibrationBucket } from '../predictions/metrics'

/** Favourite-pick reliability diagram. Empty bins are drawn as the axis, not as points. */
export function calibrationSvg(input: {
  sport: string
  buckets: CalibrationBucket[]
  counted: number
  logLoss: number | null
  version?: string
}): string {
  const width = 960
  const height = 640
  const left = 84
  const right = 36
  const top = 72
  const bottom = 72
  const plotW = width - left - right
  const plotH = height - top - bottom
  const x = (value: number) => left + value * plotW
  const y = (value: number) => top + (1 - value) * plotH
  const ticks = [0, 0.2, 0.4, 0.6, 0.8, 1]
  const grid = ticks
    .map((tick) => {
      const label = tick.toFixed(1)
      return `<line x1="${x(tick)}" y1="${top}" x2="${x(tick)}" y2="${top + plotH}" stroke="#e7e5e4"/>
        <line x1="${left}" y1="${y(tick)}" x2="${left + plotW}" y2="${y(tick)}" stroke="#e7e5e4"/>
        <text x="${x(tick)}" y="${top + plotH + 28}" text-anchor="middle" font-size="16" fill="#44403c">${label}</text>
        <text x="${left - 12}" y="${y(tick) + 5}" text-anchor="end" font-size="16" fill="#44403c">${label}</text>`
    })
    .join('')
  const occupied = input.buckets.filter((bucket) => bucket.count > 0 && bucket.meanPredicted != null && bucket.observed != null)
  const maxCount = Math.max(1, ...occupied.map((bucket) => bucket.count))
  const points = occupied
    .map((bucket) => {
      const radius = 6 + 16 * Math.sqrt(bucket.count / maxCount)
      const cx = x(bucket.meanPredicted as number)
      const cy = y(bucket.observed as number)
      return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${radius.toFixed(1)}" fill="#0f6e56" fill-opacity="0.85"/>
        <text x="${cx.toFixed(1)}" y="${(cy - radius - 6).toFixed(1)}" text-anchor="middle" font-size="13" fill="#1c1917">${bucket.count}</text>`
    })
    .join('')
  const loss = input.logLoss == null ? 'n/a' : input.logLoss.toFixed(3)
  const title = input.sport === 'cricket' ? 'Cricket' : 'Chess'
  const version = input.version ? `${input.version} · ` : ''
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#f7f4ef"/>
  <text x="${left}" y="36" font-size="28" font-family="Georgia, serif" fill="#1c1917">${title} favourite reliability</text>
  <text x="${left}" y="58" font-size="16" font-family="Georgia, serif" fill="#57534e">${version}${input.counted} walk-forward forecasts · log loss ${loss} · marker area is the bin count</text>
  ${grid}
  <line x1="${x(0)}" y1="${y(0)}" x2="${x(1)}" y2="${y(1)}" stroke="#a8a29e" stroke-dasharray="6 6"/>
  ${points}
  <text x="${left + plotW / 2}" y="${height - 16}" text-anchor="middle" font-size="16" fill="#44403c">Mean predicted probability of the favourite</text>
  <text x="22" y="${top + plotH / 2}" text-anchor="middle" font-size="16" fill="#44403c" transform="rotate(-90 22 ${top + plotH / 2})">Observed frequency</text>
</svg>`
}
