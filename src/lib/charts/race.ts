import { pickFreshest } from '../snapshots'
import { COMPARE_BACKGROUND, contrastRatio } from '../compare/colours'
import { ukDay } from '../format'

/** Ten strokes that clear WCAG AA as text on the page background. */
export const RACE_COLOURS = [
  '#f0c14d',
  '#8ec8ff',
  '#ffb8aa',
  '#b6f3cf',
  '#e7c4ff',
  '#ffe08a',
  '#9ae0ff',
  '#ffd0b0',
  '#d5f5a2',
  '#ffc0d4',
] as const

export type RaceRow = {
  personCode: string
  name: string
  rank: number | null
  score: number | null
  isDemo: boolean
}

export type RaceSnapshot = {
  asOf: string
  computedAt: string
  kind: string
  rows: RaceRow[]
}

export type RaceEntry = {
  personCode: string
  name: string
  rank: number
  score: number | null
  isDemo: boolean
  colour: string
}

export type RaceFrame = {
  asOf: string
  kind: string
  entries: RaceEntry[]
}

export function raceColour(personCode: string): string {
  let hash = 0
  for (const char of personCode) hash = (hash * 33 + char.charCodeAt(0)) >>> 0
  return RACE_COLOURS[hash % RACE_COLOURS.length]
}

export function raceColoursPassContrast(): boolean {
  return RACE_COLOURS.every((colour) => contrastRatio(colour, COMPARE_BACKGROUND) >= 4.5)
}

/** Newest snapshot on each date, then the ranked top of that sheet. */
export function raceFrames(snapshots: RaceSnapshot[], limit = 10): RaceFrame[] {
  const stamped = snapshots
    .filter((snapshot) => snapshot.asOf)
    .map((snapshot) => ({ ...snapshot, asOf: ukDay(snapshot.asOf) ?? snapshot.asOf.slice(0, 10) }))
  const byDate = new Map<string, RaceSnapshot>()
  for (const snapshot of stamped) {
    const existing = byDate.get(snapshot.asOf)
    const chosen = existing ? pickFreshest([existing, snapshot]) : snapshot
    if (chosen) byDate.set(snapshot.asOf, chosen)
  }
  return [...byDate.values()]
    .sort((a, b) => a.asOf.localeCompare(b.asOf))
    .map((snapshot) => ({
      asOf: snapshot.asOf,
      kind: snapshot.kind || 'snapshot',
      entries: snapshot.rows
        .filter((row): row is RaceRow & { rank: number } => typeof row.rank === 'number' && row.rank > 0)
        .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
        .slice(0, limit)
        .map((row) => ({
          personCode: row.personCode,
          name: row.name,
          rank: row.rank,
          score: row.score,
          isDemo: row.isDemo,
          colour: raceColour(row.personCode),
        })),
    }))
    .filter((frame) => frame.entries.length > 0)
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Static picture of one frame, used for the branded PNG. */
export function raceSvg(frame: RaceFrame): string {
  const width = 1100
  const rowH = 48
  const height = 36 + frame.entries.length * rowH
  const max = Math.max(...frame.entries.map((entry) => entry.score ?? 0), 1)
  const bars = frame.entries
    .map((entry, index) => {
      const y = 24 + index * rowH
      const bar = Math.max(8, ((entry.score ?? max * (1 - (entry.rank - 1) / 12)) / max) * 620)
      const score = entry.score == null ? '' : entry.score.toFixed(1)
      return `<text x="16" y="${y + 22}" fill="${entry.colour}" font-size="22" font-family="sans-serif">${entry.rank}</text><text x="56" y="${y + 22}" fill="#f6f1e8" font-size="22" font-family="sans-serif">${escapeXml(entry.name)}</text><rect x="420" y="${y + 6}" width="${bar.toFixed(1)}" height="28" fill="${entry.colour}" /><text x="${(428 + bar).toFixed(1)}" y="${y + 26}" fill="#f6f1e8" font-size="18" font-family="sans-serif">${score}</text>`
    })
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${bars}</svg>`
}
