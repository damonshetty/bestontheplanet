import { formatUkDate, formatUkDateTime, ukDay } from '@/lib/format'
import { count } from '@/lib/forecasts/public'

/** The fields the public track-record sentences need. Counts come from these rows. */
export type TrackLock = {
  id: string
  sport: string
  startsAt: string
  lockedAt: string
  model: string
  fixtureCredit: string | null
  fixtureCheckedOn: string
  evaluation: { correct: boolean } | null
}

export type TrackCopy = {
  locked: number
  scored: number
  inventory: string
  sources: string
  months: string
  draws: string
  chess: string | null
}

const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const checkedFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

function joinAnd(items: string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  if (items.length === 2) return `${items[0]} and ${items[1]}`
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`
}

function uniqueInOrder(values: Iterable<string>): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const value of values) {
    const trimmed = value.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    out.push(trimmed)
  }
  return out
}

function startDay(lock: TrackLock): string {
  return ukDay(lock.startsAt) ?? lock.startsAt.slice(0, 10)
}

function monthLabel(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number)
  if (!year || !monthNumber) return month
  return monthFormat.format(new Date(Date.UTC(year, monthNumber - 1, 1)))
}

function checkedOn(day: string): string {
  const [year, month, date] = day.split('-').map(Number)
  if (!year || !month || !date) return day
  return checkedFormat.format(new Date(Date.UTC(year, month - 1, date)))
}

/**
 * Sentences for the forecasts page. Every count is taken from the locked rows.
 * A sentence that would name a result the rows do not hold is not written here.
 */
export function trackCopy(
  locks: readonly TrackLock[],
  drawnIds: ReadonlySet<string>,
  champion: { id: string; promotedAt: string | null } | null,
): TrackCopy {
  const ordered = [...locks].sort((a, b) => startDay(a).localeCompare(startDay(b)) || a.id.localeCompare(b.id))
  const scored = ordered.filter((lock) => lock.evaluation != null)
  return {
    locked: ordered.length,
    scored: scored.length,
    inventory: inventorySentence(ordered),
    sources: sourceSentences(ordered),
    months: monthSentence(ordered),
    draws: drawSentence(ordered, drawnIds),
    chess: chessSentence(ordered, champion),
  }
}

function inventorySentence(locks: readonly TrackLock[]): string {
  if (locks.length === 0) return 'There are no locked forecasts.'
  const first = formatUkDate(locks[0]!.startsAt)
  const last = formatUkDate(locks[locks.length - 1]!.startsAt)
  const sports = new Map<string, number>()
  const sportOrder: string[] = []
  for (const lock of locks) {
    if (!sports.has(lock.sport)) sportOrder.push(lock.sport)
    sports.set(lock.sport, (sports.get(lock.sport) ?? 0) + 1)
  }
  const sportText =
    sportOrder.length === 1
      ? `all ${sportOrder[0]}`
      : sportOrder.map((sport) => `${count(sports.get(sport) ?? 0)} ${sport}`).join(' and ')
  const models = uniqueInOrder(locks.map((lock) => lock.model))
  const times = uniqueInOrder(locks.map((lock) => lock.lockedAt))
  const opening =
    locks.length === 1
      ? `There is 1 locked forecast, ${sportText}`
      : `There are ${count(locks.length)} locked forecasts, ${sportText}`
  const when =
    times.length === 1
      ? `${locks.length === 1 ? 'It was' : 'They were'} locked at ${formatUkDateTime(times[0]!)}`
      : `They were locked at ${count(times.length)} different times`
  return `${opening}, from ${first} to ${last}. ${when} by ${joinAnd(models)}.`
}

function sourceSentences(locks: readonly TrackLock[]): string {
  const sports: string[] = []
  for (const lock of locks) {
    if (!sports.includes(lock.sport)) sports.push(lock.sport)
  }
  return sports
    .map((sport) => {
      const rows = locks.filter((lock) => lock.sport === sport)
      const label = sport === 'cricket' ? 'Cricket' : sport === 'chess' ? 'Chess' : sport
      const credits = uniqueInOrder(rows.flatMap((row) => (row.fixtureCredit ? [row.fixtureCredit] : [])))
      const credited =
        credits.length > 0
          ? `are credited to ${joinAnd(credits).replace(/\.+$/, '')}`
          : 'have no credit stored on the track'
      const checked = uniqueInOrder(rows.map((row) => row.fixtureCheckedOn)).sort()
      const checkedText =
        checked.length > 0 ? ` Checked on ${joinAnd(checked.map((day) => checkedOn(day)))}.` : ''
      return `${label} fixtures ${credited}.${checkedText}`
    })
    .join(' ')
}

function monthSentence(locks: readonly TrackLock[]): string {
  const months = new Map<string, { locked: number; scored: number }>()
  for (const lock of locks) {
    const month = startDay(lock).slice(0, 7)
    const row = months.get(month) ?? { locked: 0, scored: 0 }
    row.locked += 1
    if (lock.evaluation) row.scored += 1
    months.set(month, row)
  }
  const parts = [...months.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, row]) => {
      const scored = row.scored === 0 ? 'none scored' : `${count(row.scored)} scored`
      return `${monthLabel(month)}, ${count(row.locked)} locked and ${scored}`
    })
  if (parts.length === 0) return ''
  return `By the month a match starts: ${parts.join('; ')}.`
}

function drawSentence(locks: readonly TrackLock[], drawnIds: ReadonlySet<string>): string {
  const draws = locks.filter((lock) => drawnIds.has(lock.id) && lock.evaluation == null).length
  if (draws === 0) return 'No drawn Test is left unscored.'
  if (draws === 1) return '1 drawn Test is not scored, because this model has no draw term.'
  return `${count(draws)} drawn Tests are not scored, because this model has no draw term.`
}

function chessSentence(
  locks: readonly TrackLock[],
  champion: { id: string; promotedAt: string | null } | null,
): string | null {
  const chess = locks.filter((lock) => lock.sport === 'chess')
  if (!champion && chess.length === 0) return null
  const models = uniqueInOrder(chess.map((lock) => lock.model))
  const uses =
    champion != null
      ? `${champion.id}${champion.promotedAt ? ` from ${formatUkDate(champion.promotedAt)}` : ''}`
      : joinAnd(models)
  const locked =
    chess.length === 0
      ? 'No chess game has been locked.'
      : chess.length === 1
        ? '1 chess game is locked.'
        : `${count(chess.length)} chess games are locked.`
  const scoredCount = chess.filter((lock) => lock.evaluation != null).length
  const scored =
    chess.length === 0
      ? ''
      : scoredCount === 0
        ? ' None has been scored.'
        : scoredCount === 1
          ? ' 1 has been scored.'
          : ` ${count(scoredCount)} have been scored.`
  const otherModels = models.filter((model) => model !== champion?.id)
  const withModels = otherModels.length > 0 ? ` Locked with ${joinAnd(models)}.` : ''
  return `Chess forecasts use ${uses}. ${locked}${scored}${withModels}`
}
