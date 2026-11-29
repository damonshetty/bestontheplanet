import { adapterWeight, plackettLuceGradients } from './adapters'
import { daysBetween, monthsToDays } from './dates'
import { inflateDeviation, updateGlickoPeriod } from './glicko'
import { marginMultiplier } from './margin'
import type { EngineResult, ScoringConfig } from './types'

/**
 * Extended rating replay used when a method sets uncertainty, margin or a sport adapter.
 * The point rating is still Elo (K, tier, margin, adapter weight) so those parameters
 * move the number the backtest tunes. Rating deviation and volatility are Glicko-2.
 * Formula 1 with `plackett-luce` replaces the mean-field Elo step with a Plackett-Luce
 * gradient. Cricket replaces it with score-aware pairwise results, each down-weighted
 * so one innings is not N−1 full matches.
 * Samples fed to the published blocks stay one per player per event, as in the 0.1 path.
 */

export type ReplaySample = {
  personId: string
  date: string
  tier: number
  outcome: number
  opposition: number | null
  score: number | null
  official: number | null
}

export type RatingBand = {
  rd: number
  low: number
  high: number
}

type PlayerState = {
  rating: number
  rd: number
  sigma: number
  lastDate: string | null
}

const CONFIDENCE = 1.96

function clampTier(tier: number): number {
  if (!Number.isFinite(tier)) return 1
  return Math.min(5, Math.max(1, tier))
}

function counts(result: EngineResult, asOf: string): boolean {
  if (result.status !== 'verified') return false
  if (!result.secondSourceUrl || result.secondSourceUrl.trim() === '') return false
  return daysBetween(result.eventDate, asOf) >= 0
}

function kFor(tier: number, kFactor: number): number {
  const scaled = (clampTier(tier) / 3) * kFactor
  return Math.min(kFactor * 1.5, Math.max(kFactor * 0.5, scaled))
}

function expectedScore(own: number, other: number, scale: number): number {
  return 1 / (1 + 10 ** ((other - own) / scale))
}

function explicitOutcome(result: EngineResult): number | null {
  if (result.outcome === 'win') return 1
  if (result.outcome === 'loss') return 0
  if (result.outcome === 'draw') return 0.5
  return null
}

function pairKey(result: EngineResult): string {
  const opponent = result.opponentId as string
  const [first, second] = [result.personId, opponent].sort()
  return `${result.eventId}|${first}|${second}`
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function blank(config: ScoringConfig): PlayerState {
  return {
    rating: config.elo.initial,
    rd: config.uncertainty?.initialDeviation ?? 0,
    sigma: config.uncertainty?.volatility ?? 0.06,
    lastDate: null,
  }
}

function marginOf(rows: EngineResult[]): number | null {
  for (const row of rows) {
    if (row.margin != null && Number.isFinite(row.margin) && row.margin > 0) return row.margin
  }
  return null
}

export function officialSample(
  personId: string,
  row: EngineResult | undefined,
  officialByPerson?: Readonly<Record<string, number>>,
): number | null {
  const fromPerson = officialByPerson?.[personId]
  if (fromPerson != null && Number.isFinite(fromPerson)) return fromPerson
  return row?.officialPercentile ?? null
}

export function replayRatings(
  config: ScoringConfig,
  results: EngineResult[],
  asOf: string,
  officialByPerson?: Readonly<Record<string, number>>,
): { byPerson: Map<string, ReplaySample[]>; elo: Map<string, number>; bands: Map<string, RatingBand> } {
  const windowDays = monthsToDays(config.windowMonths)
  const inWindow = results.filter((result) => counts(result, asOf) && daysBetween(result.eventDate, asOf) <= windowDays)
  const state = new Map<string, PlayerState>()
  const samples: ReplaySample[] = []
  const read = (id: string) => state.get(id) ?? blank(config)

  const h2h = new Map<string, EngineResult[]>()
  const fields = new Map<string, EngineResult[]>()
  for (const result of inWindow) {
    if (result.opponentId && result.opponentId !== result.personId) {
      const key = pairKey(result)
      h2h.set(key, [...(h2h.get(key) ?? []), result])
    } else if (!result.opponentId) {
      fields.set(result.eventId, [...(fields.get(result.eventId) ?? []), result])
    }
  }

  type Item = { date: string; key: string; apply: () => void }
  const timeline: Item[] = []

  for (const [key, rows] of h2h) {
    const canonical = [...rows].sort((a, b) => a.id.localeCompare(b.id))[0]
    timeline.push({
      date: canonical.eventDate,
      key,
      apply: () => applyHeadToHead(config, state, samples, rows, canonical, read, officialByPerson),
    })
  }
  for (const [key, rows] of fields) {
    const date = [...rows].sort((a, b) => a.eventDate.localeCompare(b.eventDate))[0].eventDate
    timeline.push({
      date,
      key: `field|${key}`,
      apply: () => applyField(config, state, samples, rows, read, officialByPerson),
    })
  }
  timeline.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key))
  for (const item of timeline) item.apply()

  const elo = new Map<string, number>()
  const bands = new Map<string, RatingBand>()
  for (const [id, player] of state) {
    const published = config.uncertainty ? advanceTo(config, player, asOf) : player
    elo.set(id, published.rating)
    if (config.uncertainty) {
      const low = published.rating - CONFIDENCE * published.rd
      const high = published.rating + CONFIDENCE * published.rd
      bands.set(id, { rd: round2(published.rd), low: round2(low), high: round2(high) })
    }
  }

  const byPerson = new Map<string, ReplaySample[]>()
  for (const sample of samples) {
    const list = byPerson.get(sample.personId) ?? []
    list.push(sample)
    byPerson.set(sample.personId, list)
  }
  for (const id of elo.keys()) {
    if (!byPerson.has(id)) byPerson.set(id, [])
  }
  return { byPerson, elo, bands }
}

function advanceTo(config: ScoringConfig, player: PlayerState, asOf: string): PlayerState {
  const uncertainty = config.uncertainty
  if (!uncertainty || !player.lastDate) return player
  const periods = Math.max(0, daysBetween(player.lastDate, asOf) / uncertainty.ratingPeriodDays)
  const next = inflateDeviation(player, periods, uncertainty.maxDeviation)
  return { ...player, rd: next.rd }
}

function prepare(config: ScoringConfig, player: PlayerState, date: string): PlayerState {
  const uncertainty = config.uncertainty
  if (!uncertainty || !player.lastDate) return player
  const periods = daysBetween(player.lastDate, date) / uncertainty.ratingPeriodDays
  const extra = Math.max(0, periods - 1)
  if (extra <= 0) return player
  const next = inflateDeviation(player, extra, uncertainty.maxDeviation)
  return { ...player, rd: next.rd }
}

function remember(state: Map<string, PlayerState>, id: string, player: PlayerState): void {
  state.set(id, player)
}

function applyElo(
  config: ScoringConfig,
  own: number,
  other: number,
  outcome: number,
  tier: number,
  weight: number,
): number {
  const k = kFor(tier, config.elo.kFactor) * weight
  return own + k * (outcome - expectedScore(own, other, config.elo.scale))
}

function applyDeviation(
  config: ScoringConfig,
  own: PlayerState,
  other: PlayerState,
  outcome: number,
  weight: number,
): Pick<PlayerState, 'rd' | 'sigma'> {
  if (!config.uncertainty) return { rd: own.rd, sigma: own.sigma }
  const next = updateGlickoPeriod(
    { rating: own.rating, rd: own.rd, sigma: own.sigma },
    [{ rating: other.rating, rd: other.rd, score: outcome, weight }],
    config.uncertainty.tau,
    { minRd: config.uncertainty.minDeviation, maxRd: config.uncertainty.maxDeviation },
  )
  return { rd: next.rd, sigma: next.sigma }
}

function applyHeadToHead(
  config: ScoringConfig,
  state: Map<string, PlayerState>,
  samples: ReplaySample[],
  rows: EngineResult[],
  canonical: EngineResult,
  read: (id: string) => PlayerState,
  officialByPerson?: Readonly<Record<string, number>>,
): void {
  const person = canonical.personId
  const opponent = canonical.opponentId as string
  const stated = explicitOutcome(canonical)
  const outcome = stated ?? (canonical.position === 1 ? 1 : canonical.position != null && canonical.position > 1 ? 0 : 0.5)
  const context = rows.find((row) => row.timeControl || row.cricketFormat || row.cricketRole) ?? canonical
  const weight =
    marginMultiplier(marginOf(rows), config.marginOfVictory) *
    adapterWeight(
      {
        ...canonical,
        margin: marginOf(rows),
        timeControl: context.timeControl ?? canonical.timeControl,
        cricketFormat: context.cricketFormat ?? canonical.cricketFormat,
        cricketRole: context.cricketRole ?? canonical.cricketRole,
      },
      config.adapter,
    )
  const left = prepare(config, read(person), canonical.eventDate)
  const right = prepare(config, read(opponent), canonical.eventDate)
  const leftRating = applyElo(config, left.rating, right.rating, outcome, canonical.eventTier, weight)
  const rightRating = applyElo(config, right.rating, left.rating, outcome === 0.5 ? 0.5 : 1 - outcome, canonical.eventTier, weight)
  const leftDev = applyDeviation(config, left, right, outcome, weight)
  const rightDev = applyDeviation(config, right, left, outcome === 0.5 ? 0.5 : 1 - outcome, weight)
  remember(state, person, { rating: leftRating, ...leftDev, lastDate: canonical.eventDate })
  remember(state, opponent, { rating: rightRating, ...rightDev, lastDate: canonical.eventDate })

  const rowFor = (id: string) => rows.find((row) => row.personId === id)
  const push = (id: string, ownOutcome: number, otherRating: number) => {
    const row = rowFor(id)
    samples.push({
      personId: id,
      date: canonical.eventDate,
      tier: clampTier(canonical.eventTier),
      outcome: ownOutcome,
      opposition: otherRating / config.elo.initial,
      score: row?.score ?? null,
      official: officialSample(id, row, officialByPerson),
    })
  }
  push(person, outcome, right.rating)
  push(opponent, outcome === 0.5 ? 0.5 : 1 - outcome, left.rating)
}

function uniqueRows(rows: EngineResult[]): EngineResult[] {
  const unique = new Map<string, EngineResult>()
  for (const row of [...rows].sort((a, b) => a.id.localeCompare(b.id))) {
    if (!unique.has(row.personId)) unique.set(row.personId, row)
  }
  return [...unique.values()]
}

function positionOutcome(position: number | null | undefined, fieldSize: number): number {
  if (fieldSize <= 1) return 1
  return (fieldSize - Math.min(fieldSize, Math.max(1, position ?? fieldSize))) / (fieldSize - 1)
}

function applyField(
  config: ScoringConfig,
  state: Map<string, PlayerState>,
  samples: ReplaySample[],
  rows: EngineResult[],
  read: (id: string) => PlayerState,
  officialByPerson?: Readonly<Record<string, number>>,
): void {
  const list = uniqueRows(rows)
  const fieldSize = list.length
  const date = [...list].sort((a, b) => a.eventDate.localeCompare(b.eventDate))[0].eventDate
  const prepared = new Map<string, PlayerState>()
  for (const row of list) prepared.set(row.personId, prepare(config, read(row.personId), date))

  const next = new Map<string, PlayerState>()
  if (config.adapter?.kind === 'cricket') {
    pairwiseField(config, list, prepared, next, date)
  } else if (config.adapter?.kind === 'formula-1' && (config.adapter.model ?? 'plackett-luce') === 'plackett-luce') {
    plackettField(config, list, prepared, next, date)
  } else {
    meanField(config, list, prepared, next, date)
  }

  for (const row of list) {
    const others = list.filter((candidate) => candidate.personId !== row.personId)
    const mean =
      others.length === 0
        ? null
        : others.reduce((sum, candidate) => sum + (prepared.get(candidate.personId)?.rating ?? config.elo.initial), 0) /
          others.length
    samples.push({
      personId: row.personId,
      date: row.eventDate,
      tier: clampTier(row.eventTier),
      outcome: positionOutcome(row.position, fieldSize),
      opposition: mean == null ? null : mean / config.elo.initial,
      score: row.score ?? null,
      official: officialSample(row.personId, row, officialByPerson),
    })
    const player = next.get(row.personId)
    if (player) remember(state, row.personId, player)
  }
}

function meanOf(others: PlayerState[], fallback: number): { rating: number; rd: number; sigma: number } {
  if (others.length === 0) return { rating: fallback, rd: 0, sigma: 0.06 }
  const rating = others.reduce((sum, player) => sum + player.rating, 0) / others.length
  const rd = others.reduce((sum, player) => sum + player.rd, 0) / others.length
  const sigma = others.reduce((sum, player) => sum + player.sigma, 0) / others.length
  return { rating, rd, sigma }
}

function meanField(
  config: ScoringConfig,
  list: EngineResult[],
  prepared: Map<string, PlayerState>,
  next: Map<string, PlayerState>,
  date: string,
): void {
  const fieldSize = list.length
  for (const row of list) {
    const own = prepared.get(row.personId) as PlayerState
    const others = list
      .filter((candidate) => candidate.personId !== row.personId)
      .map((candidate) => prepared.get(candidate.personId) as PlayerState)
    if (others.length === 0) {
      next.set(row.personId, { ...own, lastDate: date })
      continue
    }
    const mean = meanOf(others, config.elo.initial)
    const outcome = positionOutcome(row.position, fieldSize)
    const weight = marginMultiplier(row.margin, config.marginOfVictory) * adapterWeight(row, config.adapter)
    const rating = applyElo(config, own.rating, mean.rating, outcome, row.eventTier, weight)
    const deviation = applyDeviation(config, own, { ...own, ...mean }, outcome, weight)
    next.set(row.personId, { rating, ...deviation, lastDate: date })
  }
}

function plackettField(
  config: ScoringConfig,
  list: EngineResult[],
  prepared: Map<string, PlayerState>,
  next: Map<string, PlayerState>,
  date: string,
): void {
  const ordered = [...list].sort(
    (a, b) => (a.position ?? 999) - (b.position ?? 999) || a.personId.localeCompare(b.personId),
  )
  const ratings = ordered.map((row) => prepared.get(row.personId)?.rating ?? config.elo.initial)
  const gradients = plackettLuceGradients(ratings, config.elo.scale)
  const fieldSize = list.length
  for (let index = 0; index < ordered.length; index += 1) {
    const row = ordered[index]
    const own = prepared.get(row.personId) as PlayerState
    const others = ordered
      .filter((candidate) => candidate.personId !== row.personId)
      .map((candidate) => prepared.get(candidate.personId) as PlayerState)
    const mean = meanOf(others, config.elo.initial)
    const k = kFor(row.eventTier, config.elo.kFactor) * adapterWeight(row, config.adapter)
    const rating = own.rating + k * gradients[index]
    const outcome = positionOutcome(row.position, fieldSize)
    const deviation = applyDeviation(config, own, { ...own, ...mean }, outcome, 1)
    next.set(row.personId, { rating, ...deviation, lastDate: date })
  }
}

function beats(left: EngineResult, right: EngineResult): number {
  if (left.score != null && right.score != null && Number.isFinite(left.score) && Number.isFinite(right.score)) {
    if (left.score === right.score) return 0.5
    return left.score > right.score ? 1 : 0
  }
  if (left.position != null && right.position != null) {
    if (left.position === right.position) return 0.5
    return left.position < right.position ? 1 : 0
  }
  return 0.5
}

function pairwiseField(
  config: ScoringConfig,
  list: EngineResult[],
  prepared: Map<string, PlayerState>,
  next: Map<string, PlayerState>,
  date: string,
): void {
  const fieldSize = list.length
  const deltas = new Map<string, number>()
  for (const row of list) deltas.set(row.personId, 0)
  const divisor = Math.max(1, fieldSize - 1)
  const ordered = [...list].sort((a, b) => a.personId.localeCompare(b.personId))
  for (let i = 0; i < ordered.length; i += 1) {
    for (let j = i + 1; j < ordered.length; j += 1) {
      const left = ordered[i]
      const right = ordered[j]
      const leftState = prepared.get(left.personId) as PlayerState
      const rightState = prepared.get(right.personId) as PlayerState
      const outcome = beats(left, right)
      const margin =
        left.score != null && right.score != null && Number.isFinite(left.score) && Number.isFinite(right.score)
          ? Math.abs(left.score - right.score)
          : null
      const weight =
        (marginMultiplier(margin, config.marginOfVictory) *
          (adapterWeight(left, config.adapter) + adapterWeight(right, config.adapter))) /
        2 /
        divisor
      const leftDelta =
        kFor(left.eventTier, config.elo.kFactor) *
        weight *
        (outcome - expectedScore(leftState.rating, rightState.rating, config.elo.scale))
      deltas.set(left.personId, (deltas.get(left.personId) ?? 0) + leftDelta)
      deltas.set(right.personId, (deltas.get(right.personId) ?? 0) - leftDelta)
    }
  }
  for (const row of list) {
    const own = prepared.get(row.personId) as PlayerState
    const others = list
      .filter((candidate) => candidate.personId !== row.personId)
      .map((candidate) => prepared.get(candidate.personId) as PlayerState)
    const mean = meanOf(others, config.elo.initial)
    const outcome = positionOutcome(row.position, fieldSize)
    const deviation = applyDeviation(config, own, { ...own, ...mean }, outcome, adapterWeight(row, config.adapter))
    next.set(row.personId, {
      rating: own.rating + (deltas.get(row.personId) ?? 0),
      ...deviation,
      lastDate: date,
    })
  }
}
