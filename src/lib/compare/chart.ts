export type ChartPoint = {
  asOf: string
  elo: number | null
  ratingLow: number | null
  ratingHigh: number | null
}

export type ChartSeriesInput = {
  key: string
  points: ChartPoint[]
}

export type Overlay = {
  width: number
  height: number
  low: number
  high: number
  dates: string[]
  padL: number
  padR: number
  padT: number
  padB: number
  lines: { key: string; d: string }[]
  bands: { key: string; d: string }[]
  labels: { date: string; x: number }[]
}

const WIDTH = 720
const HEIGHT = 280
const PAD_L = 52
const PAD_R = 16
const PAD_T = 18
const PAD_B = 36

function latest(points: ChartPoint[], date: string): ChartPoint | undefined {
  return [...points].reverse().find((point) => point.asOf === date)
}

/** Overlaid rating lines. A band is drawn only where both ends of the interval are stored. */
export function buildOverlay(series: ChartSeriesInput[]): Overlay | null {
  const dates = [...new Set(series.flatMap((entry) => entry.points.filter((point) => point.elo != null).map((point) => point.asOf)))].sort()
  if (dates.length === 0) return null
  const values: number[] = []
  for (const entry of series) {
    for (const point of entry.points) {
      if (point.elo != null) values.push(point.elo)
      if (point.ratingLow != null) values.push(point.ratingLow)
      if (point.ratingHigh != null) values.push(point.ratingHigh)
    }
  }
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 40
  const low = min - span * 0.12
  const high = max + span * 0.12
  const xOf = (date: string) => {
    if (dates.length === 1) return PAD_L + (WIDTH - PAD_L - PAD_R) / 2
    const index = dates.indexOf(date)
    return PAD_L + (index / (dates.length - 1)) * (WIDTH - PAD_L - PAD_R)
  }
  const yOf = (value: number) => PAD_T + (1 - (value - low) / (high - low)) * (HEIGHT - PAD_T - PAD_B)
  const lines = series.map((entry) => {
    let path = ''
    let drawing = false
    for (const date of dates) {
      const point = latest(entry.points, date)
      if (!point || point.elo == null) {
        drawing = false
        continue
      }
      path += `${drawing ? 'L' : 'M'} ${xOf(date).toFixed(1)} ${yOf(point.elo).toFixed(1)} `
      drawing = true
    }
    return { key: entry.key, d: path.trim() }
  })
  const bands = series.flatMap((entry) => {
    const runs: { date: string; low: number; high: number }[][] = []
    let run: { date: string; low: number; high: number }[] = []
    for (const date of dates) {
      const point = latest(entry.points, date)
      if (point && point.ratingLow != null && point.ratingHigh != null) {
        run.push({ date, low: point.ratingLow, high: point.ratingHigh })
      } else if (run.length > 0) {
        runs.push(run)
        run = []
      }
    }
    if (run.length > 0) runs.push(run)
    return runs.map((group, index) => {
      if (group.length === 1) {
        const only = group[0]
        const x = xOf(only.date)
        const half = 6
        return {
          key: `${entry.key}#${index}`,
          d: `M ${(x - half).toFixed(1)} ${yOf(only.high).toFixed(1)} L ${(x + half).toFixed(1)} ${yOf(only.high).toFixed(1)} L ${(x + half).toFixed(1)} ${yOf(only.low).toFixed(1)} L ${(x - half).toFixed(1)} ${yOf(only.low).toFixed(1)} Z`,
        }
      }
      const upper = group.map((point) => `${xOf(point.date).toFixed(1)} ${yOf(point.high).toFixed(1)}`)
      const lower = [...group].reverse().map((point) => `${xOf(point.date).toFixed(1)} ${yOf(point.low).toFixed(1)}`)
      return { key: `${entry.key}#${index}`, d: `M ${upper[0]} L ${upper.slice(1).join(' L ')} L ${lower.join(' L ')} Z` }
    })
  })
  return {
    width: WIDTH,
    height: HEIGHT,
    low,
    high,
    dates,
    padL: PAD_L,
    padR: PAD_R,
    padT: PAD_T,
    padB: PAD_B,
    lines,
    bands,
    labels: dates.map((date) => ({ date, x: xOf(date) })),
  }
}
