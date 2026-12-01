import { ukDay } from '@/lib/format'

/**
 * Client-side view of the locked forecast table.
 * The summary always covers every row. Filters and pages do not change it.
 * A drawn Test has no evaluation: this model has no draw term, so a draw is not scored.
 */

export const PAGE_SIZES = [25, 50, 100] as const
export const DEFAULT_PAGE_SIZE = 25
export const SMALL_SAMPLE_BELOW = 30
/** Natural log of 2. A two-way coin flip puts 0.5 on the winner, so its log loss is ln 2. */
export const COIN_FLIP_TWO_WAY_LOG_LOSS = Math.log(2)

export type PageSize = (typeof PAGE_SIZES)[number]
export type ResultStatus = 'scheduled' | 'completed'
export type ResultOutcome = 'hit' | 'miss'

export type LockedForecast = {
  id: string
  sport: string
  fixture: string
  event: string
  format: string | null
  venue: string | null
  startsAt: string
  modelVersion: string
  probabilities: { id: string; probability: number }[]
  evaluation: { correct: boolean; logLoss: number } | null
}

export type DrawRecord = {
  eventDate: string
  cricketFormat?: string | null
  personId: string
  opponentId: string
  outcome: string | null
}

export type ResultRow = {
  id: string
  sport: string
  competition: string
  fixture: string
  teams: string[]
  format: string | null
  venue: string | null
  startsAt: string
  /** UK calendar day, YYYY-MM-DD. */
  day: string
  modelVersion: string
  probabilities: { id: string; probability: number }[]
  /** Null when the match has not been scored. A draw stays null. */
  correct: boolean | null
  logLoss: number | null
  drawn: boolean
}

export type ResultQuery = {
  sport: string
  comp: string
  team: string
  from: string
  to: string
  status: '' | ResultStatus
  outcome: '' | ResultOutcome
  page: number
  size: PageSize
}

export const DEFAULT_RESULT_QUERY: ResultQuery = {
  sport: '',
  comp: '',
  team: '',
  from: '',
  to: '',
  status: '',
  outcome: '',
  page: 1,
  size: DEFAULT_PAGE_SIZE,
}

export type ResultPage = {
  page: number
  pages: number
  size: PageSize
  total: number
  /** 1-based inclusive. 0 when nothing matches. */
  from: number
  to: number
  rows: ResultRow[]
}

export type ResultFilterOptions = {
  sports: string[]
  competitions: string[]
  statuses: ResultStatus[]
  outcomes: ResultOutcome[]
}

export type SummaryId = 'odi' | 't20' | 'test' | 'all'

export type FormatSummary = {
  id: SummaryId
  label: string
  /** Scored matches only. Draws are not included. */
  scored: number
  hits: number
  /** Null when nothing was scored, so the page can show an em dash instead of 0%. */
  hitRate: number | null
  logLoss: number | null
  baseline: number
  comparedWithCoinFlip: 'better' | 'worse' | 'same' | null
  /** Absolute gap against ln 2. Null when nothing was scored. */
  margin: number | null
  smallSample: boolean
  drawsUnscored: number
}

const FORMAT_ORDER: { id: Exclude<SummaryId, 'all'>; label: string }[] = [
  { id: 'odi', label: 'ODI' },
  { id: 't20', label: 'T20I' },
  { id: 'test', label: 'Test' },
]

const DAY = /^\d{4}-\d{2}-\d{2}$/
const FILTER_KEYS = ['sport', 'comp', 'team', 'from', 'to', 'status', 'outcome'] as const

export function sportLabel(sport: string): string {
  if (sport === 'cricket') return 'Cricket'
  if (sport === 'chess') return 'Chess'
  return sport
}

export function formatLabel(format: string | null): string {
  if (format === 'test') return 'Test'
  if (format === 'odi') return 'ODI'
  if (format === 't20') return 'T20I'
  return format || '—'
}

export function isScored(row: ResultRow): boolean {
  return row.correct != null && typeof row.logLoss === 'number' && Number.isFinite(row.logLoss)
}

export function isUnscoredDraw(row: ResultRow): boolean {
  return row.drawn && !isScored(row)
}

export function rowStatus(row: ResultRow): ResultStatus {
  return isScored(row) || isUnscoredDraw(row) ? 'completed' : 'scheduled'
}

export function rowOutcome(row: ResultRow): ResultOutcome | null {
  if (!isScored(row)) return null
  return row.correct ? 'hit' : 'miss'
}

/**
 * Locked rows whose Cricsheet result is a Test draw. A draw is not an evaluation:
 * the published model names two winners and does not score a draw.
 */
export function unscoredDrawIds(rows: readonly LockedForecast[], records: readonly DrawRecord[]): Set<string> {
  const draws = records.filter((record) => record.outcome === 'draw' && record.cricketFormat === 'test')
  const ids = new Set<string>()
  for (const row of rows) {
    if (row.evaluation || row.format !== 'test') continue
    const day = ukDay(row.startsAt) ?? row.startsAt.slice(0, 10)
    const teams = new Set(row.probabilities.map((outcome) => outcome.id))
    const matched = draws.some(
      (record) => record.eventDate === day && teams.has(record.personId) && teams.has(record.opponentId),
    )
    if (matched) ids.add(row.id)
  }
  return ids
}

export function toResultRows(locked: readonly LockedForecast[], drawnIds: ReadonlySet<string>): ResultRow[] {
  return locked.map((row) => ({
    id: row.id,
    sport: row.sport,
    competition: row.event,
    fixture: row.fixture,
    teams: row.probabilities.map((outcome) => outcome.id),
    format: row.format,
    venue: row.venue,
    startsAt: row.startsAt,
    day: ukDay(row.startsAt) ?? row.startsAt.slice(0, 10),
    modelVersion: row.modelVersion,
    probabilities: row.probabilities,
    correct: row.evaluation?.correct ?? null,
    logLoss: row.evaluation && Number.isFinite(row.evaluation.logLoss) ? row.evaluation.logLoss : null,
    drawn: drawnIds.has(row.id) && row.evaluation == null,
  }))
}

function uniqueSorted(values: Iterable<string>): string[] {
  return [...new Set(values)].filter((value) => value.trim() !== '').sort((a, b) => a.localeCompare(b, 'en-GB'))
}

export function resultFilterOptions(rows: readonly ResultRow[], sport = ''): ResultFilterOptions {
  const pool = sport ? rows.filter((row) => row.sport === sport) : rows
  const statuses: ResultStatus[] = []
  if (pool.some((row) => rowStatus(row) === 'scheduled')) statuses.push('scheduled')
  if (pool.some((row) => rowStatus(row) === 'completed')) statuses.push('completed')
  const outcomes: ResultOutcome[] = []
  if (pool.some((row) => rowOutcome(row) === 'hit')) outcomes.push('hit')
  if (pool.some((row) => rowOutcome(row) === 'miss')) outcomes.push('miss')
  return {
    sports: uniqueSorted(rows.map((row) => row.sport)),
    competitions: uniqueSorted(pool.map((row) => row.competition)),
    statuses,
    outcomes,
  }
}

function validDay(value: string): string {
  const day = value.trim()
  if (!DAY.test(day)) return ''
  const [year, month, date] = day.split('-').map(Number)
  const parsed = new Date(Date.UTC(year, month - 1, date))
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== date) return ''
  return day
}

function validPage(value: string): number {
  if (!/^[1-9]\d*$/.test(value.trim())) return 1
  const page = Number(value)
  return Number.isSafeInteger(page) ? page : 1
}

function validSize(value: string): PageSize {
  const size = Number(value)
  return (PAGE_SIZES as readonly number[]).includes(size) ? (size as PageSize) : DEFAULT_PAGE_SIZE
}

function clip(value: string, max: number): string {
  return value.trim().slice(0, max)
}

/** Read a query string. Unknown or impossible values fall back to the defaults. */
export function parseResultQuery(search: string): ResultQuery {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const status = params.get('status') ?? ''
  const outcome = params.get('outcome') ?? ''
  return {
    sport: clip(params.get('sport') ?? '', 80),
    comp: clip(params.get('comp') ?? '', 160),
    team: clip(params.get('team') ?? '', 80),
    from: validDay(params.get('from') ?? ''),
    to: validDay(params.get('to') ?? ''),
    status: status === 'scheduled' || status === 'completed' ? status : '',
    outcome: outcome === 'hit' || outcome === 'miss' ? outcome : '',
    page: validPage(params.get('page') ?? ''),
    size: validSize(params.get('size') ?? ''),
  }
}

export function serializeResultQuery(query: ResultQuery): string {
  const params = new URLSearchParams()
  if (query.sport) params.set('sport', query.sport)
  if (query.comp) params.set('comp', query.comp)
  if (query.team) params.set('team', query.team)
  if (query.from) params.set('from', query.from)
  if (query.to) params.set('to', query.to)
  if (query.status) params.set('status', query.status)
  if (query.outcome && query.status !== 'scheduled') params.set('outcome', query.outcome)
  if (query.page > 1) params.set('page', String(query.page))
  if (query.size !== DEFAULT_PAGE_SIZE) params.set('size', String(query.size))
  return params.toString()
}

export function withResultQuery(current: ResultQuery, patch: Partial<ResultQuery>): ResultQuery {
  const next: ResultQuery = { ...current, ...patch }
  const filterChanged = FILTER_KEYS.some((key) => patch[key] !== undefined && patch[key] !== current[key])
  if (filterChanged && patch.page === undefined) next.page = 1
  if (next.status === 'scheduled') next.outcome = ''
  return next
}

export function clearedResultQuery(current: ResultQuery): ResultQuery {
  return { ...DEFAULT_RESULT_QUERY, size: current.size }
}

export function filtersActive(query: ResultQuery): boolean {
  return Boolean(query.sport || query.comp || query.team || query.from || query.to || query.status || query.outcome)
}

function teamMatches(row: ResultRow, team: string): boolean {
  const needle = team.toLowerCase()
  if (!needle) return true
  const haystack = [row.fixture, ...row.teams].join('\n').toLowerCase()
  return haystack.includes(needle)
}

export function filterResultRows(rows: readonly ResultRow[], query: ResultQuery): ResultRow[] {
  return rows.filter((row) => {
    if (query.sport && row.sport !== query.sport) return false
    if (query.comp && row.competition !== query.comp) return false
    if (!teamMatches(row, query.team)) return false
    if (query.from && row.day < query.from) return false
    if (query.to && row.day > query.to) return false
    if (query.status && rowStatus(row) !== query.status) return false
    if (query.outcome && rowOutcome(row) !== query.outcome) return false
    return true
  })
}

export function paginateResults(rows: readonly ResultRow[], page: number, size: PageSize): ResultPage {
  const total = rows.length
  const pages = Math.max(1, Math.ceil(total / size))
  const current = Math.min(Math.max(1, page), pages)
  if (total === 0) return { page: 1, pages: 1, size, total: 0, from: 0, to: 0, rows: [] }
  const start = (current - 1) * size
  const slice = rows.slice(start, start + size)
  return { page: current, pages, size, total, from: start + 1, to: start + slice.length, rows: [...slice] }
}

/**
 * Drop choices the table cannot satisfy, then clamp the page to the filtered length.
 * Outcome is ignored while status is scheduled, because a hit or a miss needs a score.
 */
export function resolveResultQuery(search: string, rows: readonly ResultRow[]): ResultQuery {
  const parsed = parseResultQuery(search)
  const sportOptions = resultFilterOptions(rows)
  const sport = sportOptions.sports.includes(parsed.sport) ? parsed.sport : ''
  const options = resultFilterOptions(rows, sport)
  const status = options.statuses.includes(parsed.status as ResultStatus) ? parsed.status : ''
  const outcomeAllowed = status !== 'scheduled' && options.outcomes.includes(parsed.outcome as ResultOutcome)
  const query: ResultQuery = {
    sport,
    comp: options.competitions.includes(parsed.comp) ? parsed.comp : '',
    team: parsed.team,
    from: parsed.from,
    to: parsed.to,
    status,
    outcome: outcomeAllowed ? parsed.outcome : '',
    page: parsed.page,
    size: parsed.size,
  }
  const filtered = filterResultRows(rows, query)
  const window = paginateResults(filtered, query.page, query.size)
  return { ...query, page: window.page }
}

export function resultWindow(rows: readonly ResultRow[], query: ResultQuery): ResultPage {
  return paginateResults(filterResultRows(rows, query), query.page, query.size)
}

function summariseGroup(id: SummaryId, label: string, rows: readonly ResultRow[]): FormatSummary {
  const scored = rows.filter(isScored)
  const hits = scored.filter((row) => row.correct).length
  const logLoss = scored.length === 0 ? null : scored.reduce((sum, row) => sum + (row.logLoss ?? 0), 0) / scored.length
  let comparedWithCoinFlip: FormatSummary['comparedWithCoinFlip'] = null
  let margin: number | null = null
  if (logLoss != null) {
    margin = Math.abs(COIN_FLIP_TWO_WAY_LOG_LOSS - logLoss)
    if (logLoss < COIN_FLIP_TWO_WAY_LOG_LOSS - 1e-12) comparedWithCoinFlip = 'better'
    else if (logLoss > COIN_FLIP_TWO_WAY_LOG_LOSS + 1e-12) comparedWithCoinFlip = 'worse'
    else comparedWithCoinFlip = 'same'
  }
  return {
    id,
    label,
    scored: scored.length,
    hits,
    hitRate: scored.length === 0 ? null : hits / scored.length,
    logLoss,
    baseline: COIN_FLIP_TWO_WAY_LOG_LOSS,
    comparedWithCoinFlip,
    margin,
    smallSample: scored.length > 0 && scored.length < SMALL_SAMPLE_BELOW,
    drawsUnscored: rows.filter(isUnscoredDraw).length,
  }
}

/** One row per cricket format, then every locked forecast. Draws stay out of the rates. */
export function summariseResults(rows: readonly ResultRow[]): FormatSummary[] {
  const byFormat = FORMAT_ORDER.map((format) => summariseGroup(format.id, format.label, rows.filter((row) => row.format === format.id)))
  return [...byFormat, summariseGroup('all', 'All results', rows)]
}

export function hitRateText(row: FormatSummary): string {
  return row.hitRate == null ? '—' : `${(row.hitRate * 100).toFixed(1)}%`
}

export function logLossComparisonText(row: FormatSummary): string {
  if (row.logLoss == null || row.comparedWithCoinFlip == null || row.margin == null) return '—'
  const loss = row.logLoss.toFixed(3)
  const baseline = row.baseline.toFixed(3)
  if (row.comparedWithCoinFlip === 'same') return `${loss}, the same as a coin flip (ln 2 ≈ ${baseline})`
  const direction = row.comparedWithCoinFlip === 'better' ? 'better' : 'worse'
  return `${loss}, ${direction} than a coin flip (ln 2 ≈ ${baseline}) by ${row.margin.toFixed(3)}`
}

export function summaryNotes(row: FormatSummary): string {
  const notes: string[] = []
  if (row.smallSample) notes.push(`n=${row.scored}, small sample`)
  if (row.drawsUnscored > 0 || row.id === 'test') {
    notes.push(`Draws (unscored): ${row.drawsUnscored.toLocaleString('en-GB')}`)
  }
  return notes.join('. ')
}
