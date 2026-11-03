import { ukDay } from '../format'

export type HeatOutcome = 'win' | 'loss' | 'draw' | 'other'

export type HeatMatch = {
  date: string
  eventName: string
  outcome: string | null
  position: number | null
}

export type HeatCell = {
  date: string
  glyph: string
  outcome: HeatOutcome
  label: string
}

export type HeatWeek = {
  start: string
  days: (HeatCell | null)[]
}

const DAY = 86_400_000

function utc(iso: string): number {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

function iso(time: number): string {
  return new Date(time).toISOString().slice(0, 10)
}

function monday(time: number): number {
  const day = new Date(time).getUTCDay()
  const delta = day === 0 ? 6 : day - 1
  return time - delta * DAY
}

function classify(match: HeatMatch): HeatOutcome {
  if (match.outcome === 'win' || match.outcome === 'loss' || match.outcome === 'draw') return match.outcome
  return 'other'
}

function glyphFor(outcome: HeatOutcome, position: number | null): string {
  if (outcome === 'win') return 'W'
  if (outcome === 'loss') return 'L'
  if (outcome === 'draw') return 'D'
  if (position != null) return String(position)
  return '·'
}

/** One cell per day. Several logged results on the same day stay in the label. */
export function formCalendar(matches: HeatMatch[], weeks = 26): HeatWeek[] {
  const dated = matches
    .filter((match) => /^\d{4}-\d{2}-\d{2}/.test(match.date))
    .map((match) => ({ ...match, date: ukDay(match.date) ?? match.date.slice(0, 10) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.eventName.localeCompare(b.eventName))
  if (dated.length === 0) return []
  const byDate = new Map<string, HeatMatch[]>()
  for (const match of dated) {
    const rows = byDate.get(match.date) ?? []
    rows.push(match)
    byDate.set(match.date, rows)
  }
  const last = utc(dated[dated.length - 1].date)
  const weekStarts: number[] = []
  for (let weekStart = monday(utc(dated[0].date)); weekStart <= monday(last); weekStart += 7 * DAY) weekStarts.push(weekStart)
  const shown = weekStarts.slice(-weeks)
  const result: HeatWeek[] = []
  for (const weekStart of shown) {
    const days: (HeatCell | null)[] = []
    for (let offset = 0; offset < 7; offset += 1) {
      const date = iso(weekStart + offset * DAY)
      const rows = byDate.get(date)
      if (!rows) {
        days.push(null)
        continue
      }
      const outcomes = rows.map(classify)
      const same = outcomes.every((outcome) => outcome === outcomes[0])
      const outcome = same ? outcomes[0] : 'other'
      const glyph = rows.length > 1 && !same ? String(rows.length) : glyphFor(outcome, rows[0].position)
      const label = rows
        .map((row) => {
          const word = row.outcome === 'win' ? 'win' : row.outcome === 'loss' ? 'loss' : row.outcome === 'draw' ? 'draw' : row.position != null ? `P${row.position}` : 'result'
          return `${word}, ${row.eventName}`
        })
        .join('; ')
      days.push({ date, glyph, outcome, label })
    }
    result.push({ start: iso(weekStart), days })
  }
  return result
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

const HEAT_FILL: Record<HeatOutcome, string> = {
  win: '#b6f3cf',
  loss: '#ffb8aa',
  draw: '#f0c14d',
  other: '#1b1814',
}

const HEAT_INK: Record<HeatOutcome, string> = {
  win: '#14281c',
  loss: '#3a1210',
  draw: '#23180a',
  other: '#f6f1e8',
}

export function heatmapSvg(weeks: HeatWeek[]): string {
  const size = 28
  const width = 48 + weeks.length * (size + 4)
  const height = 28 + 7 * (size + 4)
  const cells = weeks
    .flatMap((week, column) =>
      week.days.map((day, row) => {
        if (!day) return ''
        const x = 48 + column * (size + 4)
        const y = 16 + row * (size + 4)
        return `<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="${HEAT_FILL[day.outcome]}" /><text x="${x + size / 2}" y="${y + 18}" text-anchor="middle" fill="${HEAT_INK[day.outcome]}" font-size="12" font-family="sans-serif">${escapeXml(day.glyph)}</text>`
      }),
    )
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${cells}</svg>`
}

export function formTally(matches: HeatMatch[]): { wins: number; losses: number; draws: number; other: number } {
  const tally = { wins: 0, losses: 0, draws: 0, other: 0 }
  for (const match of matches) {
    if (!/^\d{4}-\d{2}-\d{2}/.test(match.date)) continue
    const outcome = classify(match)
    if (outcome === 'win') tally.wins += 1
    else if (outcome === 'loss') tally.losses += 1
    else if (outcome === 'draw') tally.draws += 1
    else tally.other += 1
  }
  return tally
}
