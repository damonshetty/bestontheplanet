export type LoggedFigure = {
  person: string
  event: string
  date: string
  score: number | null
  position: number | null
  /** Race finish. Qualifying is a separate logged figure and is often absent. */
  qualifying: number | null
  /** Logged century count for that event. Absent unless a result stored one. */
  centuries: number | null
  /** Logged frames for that event, used only as the denominator of a century rate. */
  frames: number | null
  isDemo: boolean
}

export type SpreadPoint = {
  person: string
  event: string
  date: string
  average: number
  isDemo: boolean
}

export type AverageSpread = {
  points: SpreadPoint[]
  low: number
  high: number
}

/** Three-dart averages only when a verified result stored the figure in `score`. */
export function dartsAverageSpread(rows: LoggedFigure[]): AverageSpread | null {
  const points = rows.flatMap((row) => {
    if (row.score == null || !Number.isFinite(row.score)) return []
    return [{ person: row.person, event: row.event, date: row.date, average: row.score, isDemo: row.isDemo }]
  })
  if (points.length === 0) return null
  const values = points.map((point) => point.average)
  return { points, low: Math.min(...values), high: Math.max(...values) }
}

export type CenturyRate = {
  person: string
  centuries: number
  frames: number
  rate: number
  isDemo: boolean
}

/** Centuries per frame. Both numbers have to be stored. A missing count is not zero. */
export function snookerCenturyRate(rows: LoggedFigure[]): CenturyRate[] | null {
  const byPerson = new Map<string, { centuries: number; frames: number; isDemo: boolean }>()
  for (const row of rows) {
    if (row.centuries == null || row.frames == null || row.frames <= 0) continue
    const current = byPerson.get(row.person) ?? { centuries: 0, frames: 0, isDemo: row.isDemo }
    current.centuries += row.centuries
    current.frames += row.frames
    current.isDemo = current.isDemo || row.isDemo
    byPerson.set(row.person, current)
  }
  if (byPerson.size === 0) return null
  return [...byPerson.entries()]
    .map(([person, total]) => ({
      person,
      centuries: total.centuries,
      frames: total.frames,
      rate: total.centuries / total.frames,
      isDemo: total.isDemo,
    }))
    .sort((a, b) => b.rate - a.rate || a.person.localeCompare(b.person))
}

export type PacePoint = {
  person: string
  event: string
  date: string
  qualifying: number
  race: number
  isDemo: boolean
}

/** One point per event where both a qualifying place and a race place were logged. */
export function f1QualifyingVersusRace(rows: LoggedFigure[]): PacePoint[] | null {
  const points = rows.flatMap((row) => {
    if (row.qualifying == null || row.position == null) return []
    return [{ person: row.person, event: row.event, date: row.date, qualifying: row.qualifying, race: row.position, isDemo: row.isDemo }]
  })
  return points.length === 0 ? null : points
}
