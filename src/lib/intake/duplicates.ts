import { formatUkDate, ukDay } from '../format'

/** Duplicate check for logged results: same event, same date (±1 day), same players in any order. */
export type Candidate = { eventName: string; date: string; players: string[] }
/** `dateTo` covers events that run over several days: a logged event's start date to its last possible day. */
export type Existing = Candidate & { kind: 'result' | 'queued'; ref: string; dateTo?: string }
export type DuplicateReport = { exact: Existing[]; possible: Existing[] }

const STOP = new Set(['the', 'a', 'of', 'and'])

export function normalise(value: string, dropFiller = false): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w && !(dropFiller && STOP.has(w)))
    .join(' ')
}

export function playerKey(players: string[]): string {
  return [...new Set(players.map((p) => normalise(p)).filter(Boolean))].sort().join('|')
}

const day = (v: string) => Date.parse(ukDay(v) ?? v.slice(0, 10)) / 86_400_000

/** Days outside the row's date range, allowing one day either side for time zones. */
function outside(date: string, row: Existing): boolean {
  const d = day(date)
  return d < day(row.date) - 1 || d > day(row.dateTo ?? row.date) + 1
}

export function findDuplicates(candidate: Candidate, existing: Existing[]): DuplicateReport {
  const event = normalise(candidate.eventName, true)
  const players = playerKey(candidate.players)
  const mine = new Set(players.split('|'))
  const report: DuplicateReport = { exact: [], possible: [] }
  for (const row of existing) {
    if (outside(candidate.date, row)) continue
    const theirs = playerKey(row.players)
    const sameEvent = normalise(row.eventName, true) === event
    if (sameEvent && theirs === players) {
      report.exact.push(row)
      continue
    }
    const overlap = theirs.split('|').filter((p) => mine.has(p)).length
    // Same players on the same day under a different event name, or the same event with most players shared.
    if ((theirs === players && players.includes('|')) || (sameEvent && overlap >= 2)) report.possible.push(row)
  }
  return report
}

/**
 * What the sender may see about near matches, before they send. Logged results are public, so they are
 * shown. Queued ones are other people's unchecked sends, so they are never described: no event text,
 * players, sender or source, only that something similar is waiting.
 */
export function nearMatchPrompt(possible: Existing[]): string[] {
  // A head-to-head is stored once per player, so A v C and C v A are the same match: show it once.
  const seen = new Map<string, string>()
  for (const p of possible.filter((x) => x.kind === 'result')) {
    const key = `${normalise(p.eventName, true)}|${p.date}|${playerKey(p.players)}`
    if (!seen.has(key)) seen.set(key, `${p.eventName}, ${formatUkDate(p.date)}: ${[...p.players].sort((a, b) => a.localeCompare(b)).join(' v ')}`)
  }
  const lines = [...seen.values()]
  if (possible.some((p) => p.kind === 'queued')) lines.push('A similar result for these players around this date that is already waiting for a check')
  return lines
}
