import { formatShortUk, ukDay } from '@/lib/format'
import { calibrationBuckets, type CalibrationBucket } from '@/lib/predictions/metrics'

/**
 * Client-side view of the locked forecast table.
 * The summary always covers every row. Filters and pages do not change it.
 * A drawn Test has no evaluation: this model has no draw term, so a draw is not scored.
 */

export const PAGE_SIZES = [25, 50, 100] as const
export const DEFAULT_PAGE_SIZE = 25
export const SMALL_SAMPLE_BELOW = 30
/** Natural log of 2. A two-way 50/50 forecast puts 0.5 on the winner, so its log loss is ln 2. */
export const COIN_FLIP_TWO_WAY_LOG_LOSS = Math.log(2)
/** Multiclass Brier of a two-way 50/50 forecast. Both outcomes are 0.5, so the score is 0.5. */
export const COIN_FLIP_TWO_WAY_BRIER = 0.5
/** A 50/50 guess of the winner. Hit rate is compared with this, and with nothing else. */
export const COIN_PICK_RATE = 0.5
/** Natural log of 3. A three-way coin puts 1/3 on each chess outcome. */
export const COIN_FLIP_THREE_WAY_LOG_LOSS = Math.log(3)
/** Multiclass Brier of a three-way coin. Each outcome is 1/3, so the score is 2/3. */
export const COIN_FLIP_THREE_WAY_BRIER = 2 / 3

export type ForecastSport = 'cricket' | 'chess'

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
  evaluation: { correct: boolean; logLoss: number; brier: number } | null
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
  /** Stored multiclass Brier. Null when the row was not scored, or the score was not stored. */
  brier: number | null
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

export type ConfidenceJudgement = 'too-high' | 'too-low' | 'about-right'

export type FormatSummary = {
  id: SummaryId
  label: string
  /** Scored matches only. Draws are not included. */
  scored: number
  hits: number
  /** Null when nothing was scored, so the page can show an em dash instead of 0%. */
  hitRate: number | null
  /** Mean probability the model gave the favourite, on scored rows only. */
  meanFavouriteProbability: number | null
  /**
   * Stated favourite probability minus how often the favourite won, in percentage
   * points at one decimal place, the same rounding as the public sentence.
   * Positive means the model was too confident. Null when nothing was scored.
   */
  confidenceGapPoints: number | null
  confidenceJudgement: ConfidenceJudgement | null
  logLoss: number | null
  /** ln 2. Shown as the log loss of a 50/50 forecast, not as a winner count. */
  logLossBaseline: number
  brier: number | null
  /** Multiclass Brier of a 50/50 forecast. */
  brierBaseline: number
  /** Favourite probability bins, including empty bins. The page leaves empty bins out. */
  calibration: CalibrationBucket[]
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

export function formatLabel(format: string | null, sport?: string): string {
  if (format === 'test') return 'Test'
  if (format === 'odi') return 'ODI'
  if (format === 't20') return 'T20I'
  if (format === 'classical' || (sport === 'chess' && !format)) return 'Classical'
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
    brier: row.evaluation && Number.isFinite(row.evaluation.brier) ? row.evaluation.brier : null,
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

/**
 * Newest match first. Same start time keeps fixture A–Z, then id, so a shared
 * day stays stable across cricket and chess pages.
 */
export function compareResultRowsNewestFirst(left: ResultRow, right: ResultRow): number {
  return right.startsAt.localeCompare(left.startsAt) || left.fixture.localeCompare(right.fixture) || left.id.localeCompare(right.id)
}

export function sortResultRowsNewestFirst(rows: readonly ResultRow[]): ResultRow[] {
  return [...rows].sort(compareResultRowsNewestFirst)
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
 * A sport page locks the sport, so a query cannot mix the other sport back in.
 */
export function resolveResultQuery(search: string, rows: readonly ResultRow[], lockedSport = ''): ResultQuery {
  const parsed = parseResultQuery(search)
  const sportOptions = resultFilterOptions(rows)
  const sport = lockedSport || (sportOptions.sports.includes(parsed.sport) ? parsed.sport : '')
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
  return paginateResults(sortResultRowsNewestFirst(filterResultRows(rows, query)), query.page, query.size)
}

/** Probability on the unique or tied favourite. A tie still has a stated probability; it is not a hit. */
export function statedFavouriteProbability(probabilities: readonly { probability: number }[]): number | null {
  if (probabilities.length === 0) return null
  let best = -Infinity
  for (const outcome of probabilities) {
    if (typeof outcome.probability === 'number' && outcome.probability > best) best = outcome.probability
  }
  return Number.isFinite(best) ? best : null
}

function meanOf(values: readonly number[], expected: number): number | null {
  if (expected === 0 || values.length !== expected) return null
  return values.reduce((sum, value) => sum + value, 0) / expected
}

/**
 * Gap between the percentages a reader sees, in percentage points.
 * Positive means the stated chance was higher than the favourite’s wins.
 */
export function confidenceGapPoints(meanFavouriteProbability: number, hitRate: number): number {
  const said = Number((meanFavouriteProbability * 100).toFixed(1))
  const won = Number((hitRate * 100).toFixed(1))
  return Number((said - won).toFixed(1))
}

export function confidenceJudgement(gapPoints: number): ConfidenceJudgement {
  if (gapPoints === 0) return 'about-right'
  return gapPoints > 0 ? 'too-high' : 'too-low'
}

function summariseGroup(
  id: SummaryId,
  label: string,
  rows: readonly ResultRow[],
  baselines: { logLoss: number; brier: number } = {
    logLoss: COIN_FLIP_TWO_WAY_LOG_LOSS,
    brier: COIN_FLIP_TWO_WAY_BRIER,
  },
): FormatSummary {
  const scored = rows.filter(isScored)
  const hits = scored.filter((row) => row.correct).length
  const hitRate = scored.length === 0 ? null : hits / scored.length
  const favouriteProbabilities = scored.flatMap((row) => {
    const probability = statedFavouriteProbability(row.probabilities)
    return probability == null ? [] : [probability]
  })
  const meanFavouriteProbability = meanOf(favouriteProbabilities, scored.length)
  const gap = hitRate == null || meanFavouriteProbability == null ? null : confidenceGapPoints(meanFavouriteProbability, hitRate)
  const briers = scored.flatMap((row) => (typeof row.brier === 'number' && Number.isFinite(row.brier) ? [row.brier] : []))
  const losses = scored.flatMap((row) => (typeof row.logLoss === 'number' && Number.isFinite(row.logLoss) ? [row.logLoss] : []))
  const calibration = calibrationBuckets(
    scored.flatMap((row) => {
      const predicted = statedFavouriteProbability(row.probabilities)
      if (predicted == null || row.correct == null) return []
      return [{ predicted, hit: row.correct ? 1 : 0 }]
    }),
  )
  return {
    id,
    label,
    scored: scored.length,
    hits,
    hitRate,
    meanFavouriteProbability,
    confidenceGapPoints: gap,
    confidenceJudgement: gap == null ? null : confidenceJudgement(gap),
    logLoss: meanOf(losses, scored.length),
    logLossBaseline: baselines.logLoss,
    brier: meanOf(briers, scored.length),
    brierBaseline: baselines.brier,
    calibration,
    smallSample: scored.length > 0 && scored.length < SMALL_SAMPLE_BELOW,
    drawsUnscored: rows.filter(isUnscoredDraw).length,
  }
}

/** One row per cricket format, then every locked forecast. Draws stay out of the rates. Chess is one overall row. */
export function summariseResults(rows: readonly ResultRow[], sport?: ForecastSport): FormatSummary[] {
  const pool = sport ? rows.filter((row) => row.sport === sport) : rows
  if (sport === 'chess') {
    return [
      summariseGroup('all', 'All games', pool, {
        logLoss: COIN_FLIP_THREE_WAY_LOG_LOSS,
        brier: COIN_FLIP_THREE_WAY_BRIER,
      }),
    ]
  }
  const byFormat = FORMAT_ORDER.map((format) =>
    summariseGroup(format.id, format.label, pool.filter((row) => row.format === format.id)),
  )
  return [...byFormat, summariseGroup('all', 'All results', pool)]
}

function countText(value: number): string {
  return value.toLocaleString('en-GB')
}

function percent1(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

function pointsPhrase(points: number): string {
  const shown = Number(Math.abs(points).toFixed(1))
  const body = Number.isInteger(shown) ? shown.toFixed(0) : shown.toFixed(1)
  return `${body} ${shown === 1 ? 'point' : 'points'}`
}

export function hitRateText(row: FormatSummary): string {
  return row.hitRate == null ? '—' : percent1(row.hitRate)
}

/** How often the favourite won, next to a 50/50 guess. This is the winner count, not a confidence score. */
export function winnerComparisonText(row: FormatSummary, sport?: ForecastSport): string {
  if (row.hitRate == null || row.scored === 0) return '—'
  const picked = `Picked the winner ${countText(row.hits)} of ${countText(row.scored)} times (${hitRateText(row)})`
  if (sport === 'chess') {
    return `${picked}. A three-way coin has no single favourite, so it is not compared here`
  }
  if (row.hitRate > COIN_PICK_RATE + 1e-12) return `${picked}, more often than a 50/50 guess`
  if (row.hitRate < COIN_PICK_RATE - 1e-12) return `${picked}, less often than a 50/50 guess`
  return `${picked}, the same as a 50/50 guess`
}

export function statedProbabilityText(row: FormatSummary): string {
  return row.meanFavouriteProbability == null ? '—' : percent1(row.meanFavouriteProbability)
}

export function confidenceGapText(row: FormatSummary): string {
  if (row.confidenceGapPoints == null || row.confidenceJudgement == null) return '—'
  if (row.confidenceJudgement === 'about-right') return '0 points'
  const size = pointsPhrase(row.confidenceGapPoints)
  return row.confidenceJudgement === 'too-high' ? `${size} too high` : `${size} too low`
}

/** Plain sentence for the confidence section. It does not call this a hit rate. */
export function confidenceText(row: FormatSummary): string {
  if (row.meanFavouriteProbability == null || row.hitRate == null || row.confidenceJudgement == null || row.confidenceGapPoints == null) {
    return '—'
  }
  const head = `Confidence: said ${percent1(row.meanFavouriteProbability)} on average, the favourite won ${hitRateText(row)}`
  if (row.confidenceJudgement === 'about-right') return `${head} — confidence about right`
  if (row.confidenceJudgement === 'too-high') return `${head} — too confident by ${pointsPhrase(row.confidenceGapPoints)}`
  return `${head} — not confident enough by ${pointsPhrase(row.confidenceGapPoints)}`
}

/**
 * Log loss and Brier beside the score of a 50/50 forecast.
 * The words afterwards describe confidence. They do not say the model picked fewer winners.
 */
export function technicalScoreText(row: FormatSummary): string {
  const parts: string[] = []
  const coin = row.logLossBaseline === COIN_FLIP_THREE_WAY_LOG_LOSS ? 'three-way coin' : '50/50 forecast'
  if (row.logLoss != null) {
    parts.push(`Log loss ${row.logLoss.toFixed(3)}. A ${coin} scores ${row.logLossBaseline.toFixed(3)}.`)
  }
  if (row.brier != null) {
    parts.push(`Brier ${row.brier.toFixed(3)}. A ${coin} scores ${row.brierBaseline.toFixed(3)}.`)
  }
  if (parts.length === 0) return '—'
  if (row.confidenceJudgement === 'too-high') parts.push('Confidence too high.')
  else if (row.confidenceJudgement === 'too-low') parts.push('Confidence too low.')
  else if (row.confidenceJudgement === 'about-right') parts.push('Confidence about right.')
  return parts.join(' ')
}

export function occupiedCalibrationBins(row: FormatSummary): CalibrationBucket[] {
  return row.calibration.filter((bin) => bin.count > 0)
}

export function calibrationBinLabel(bin: { lower: number; upper: number }): string {
  const low = Math.round(bin.lower * 100)
  const high = Math.round(bin.upper * 100)
  return `${low}% to ${high}%`
}

export type MonthScore = {
  /** YYYY-MM, from the match start. */
  month: string
  label: string
  locked: number
  scored: number
}

const monthLabelFormat = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })

function monthLabel(month: string): string {
  const [year, index] = month.split('-').map(Number)
  return monthLabelFormat.format(new Date(Date.UTC(year, index - 1, 1)))
}

/** Scored and locked counts by the month the match starts. Derived from the rows, not a fixed sentence. */
export function startMonthScores(rows: readonly { startsAt: string; scored: boolean }[]): MonthScore[] {
  const map = new Map<string, MonthScore>()
  for (const row of rows) {
    const month = row.startsAt.slice(0, 7)
    if (!/^\d{4}-\d{2}$/.test(month)) continue
    const current = map.get(month) ?? { month, label: monthLabel(month), locked: 0, scored: 0 }
    current.locked += 1
    if (row.scored) current.scored += 1
    map.set(month, current)
  }
  return [...map.values()].sort((a, b) => a.month.localeCompare(b.month))
}

export function startMonthScoreText(rows: readonly { startsAt: string; scored: boolean }[]): string {
  const months = startMonthScores(rows)
  if (months.length === 0) return ''
  const parts = months.map((month) => `${month.label}, ${countText(month.scored)} of ${countText(month.locked)} scored`)
  return `By the month a match starts: ${parts.join('. ')}.`
}

export function unscoredScoreText(lockedCount: number, scoredCount: number, draws: number): string {
  const unscored = lockedCount - scoredCount
  if (unscored <= 0) return 'Every locked forecast has been scored.'
  if (draws <= 0) return `${countText(unscored)} locked forecasts have no score yet.`
  const drawText =
    draws === 1
      ? '1 of them is a drawn Test, which this model does not score.'
      : `${countText(draws)} of them are drawn Tests, which this model does not score.`
  return `${countText(unscored)} locked forecasts have no score. ${drawText}`
}

export function sportCountText(rows: readonly { sport: string }[]): string {
  const counts = new Map<string, number>()
  for (const row of rows) counts.set(row.sport, (counts.get(row.sport) ?? 0) + 1)
  const parts = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'en-GB'))
  return parts
    .map(([sport, total]) => `${countText(total)} ${sportLabel(sport).toLowerCase()}`)
    .join(parts.length === 2 ? ' and ' : ', ')
}

/** Short UK dates for fixture checks, with one year when every date shares it. */
export function checkedOnText(dates: readonly string[]): string {
  const unique = [...new Set(dates.filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)))].sort()
  if (unique.length === 0) return ''
  const formatted = unique.map((date) => formatShortUk(date))
  const list = formatted.length === 1 ? formatted[0] : `${formatted.slice(0, -1).join(', ')} and ${formatted.at(-1)}`
  const years = [...new Set(unique.map((date) => date.slice(0, 4)))]
  return years.length === 1 ? `${list} ${years[0]}` : list
}

export function summaryNotes(row: FormatSummary): string {
  const notes: string[] = []
  if (row.smallSample) notes.push(`n=${row.scored}, small sample`)
  if (row.drawsUnscored > 0 || row.id === 'test') {
    notes.push(`Draws (unscored): ${row.drawsUnscored.toLocaleString('en-GB')}`)
  }
  return notes.join('. ')
}
