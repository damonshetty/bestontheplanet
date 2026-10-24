import { usesExtensions } from './config'
import { daysBetween, monthsToDays, recencyWeight } from './dates'
import { replayRatings, type ReplaySample } from './replay'
import type {
  EnginePerson,
  EngineResult,
  EngineRow,
  MovementLabel,
  ScoreInput,
  ScoreOutput,
  ScoringConfig,
  ScoringInput,
} from './types'

/**
 * Current-form scoring.
 *
 * Verified results need a second source. Pending and rejected results never count.
 * Only results inside the rolling window, on or before `asOf`, are used.
 * The site rating is an Elo-style rating that starts at the configured initial
 * value and moves only on those in-window results. It is not a career rating.
 * Recent-result blocks then apply an exponential half-life on top of that.
 * A missing input is excluded and the remaining weights are rescaled. It is never zero.
 * People short of the activity or coverage rules are provisional and unranked.
 * Equal scores to two decimal places share a rank. There is no hidden tie-break.
 */

type Sample = ReplaySample

type PersonFacts = {
  samples: Sample[]
  elo: number | null
  resultCount: number
  recentResultCount: number
  lastResultDate: string | null
}

function clampTier(tier: number): number {
  if (!Number.isFinite(tier)) return 1
  return Math.min(5, Math.max(1, tier))
}

function countsForScoring(result: EngineResult, asOf: string): boolean {
  if (result.status !== 'verified') return false
  if (!result.secondSourceUrl || result.secondSourceUrl.trim() === '') return false
  return daysBetween(result.eventDate, asOf) >= 0
}

function roundScore(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function expectedScore(own: number, other: number, scale: number): number {
  return 1 / (1 + 10 ** ((other - own) / scale))
}

function kFor(tier: number, kFactor: number): number {
  const scaled = (clampTier(tier) / 3) * kFactor
  return Math.min(kFactor * 1.5, Math.max(kFactor * 0.5, scaled))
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

function buildSamples(config: ScoringConfig, results: EngineResult[], asOf: string): Map<string, Sample[]> {
  const windowDays = monthsToDays(config.windowMonths)
  const inWindow = results.filter((result) => {
    if (!countsForScoring(result, asOf)) return false
    const age = daysBetween(result.eventDate, asOf)
    return age <= windowDays
  })

  const elo = new Map<string, number>()
  const rating = (id: string) => elo.get(id) ?? config.elo.initial
  const samples: Sample[] = []

  type TimelineItem = { date: string; key: string; kind: 'h2h' | 'field'; rows: EngineResult[] }
  const h2h = new Map<string, EngineResult[]>()
  const fields = new Map<string, EngineResult[]>()

  for (const result of inWindow) {
    if (result.opponentId && result.opponentId !== result.personId) {
      const key = pairKey(result)
      const rows = h2h.get(key) ?? []
      rows.push(result)
      h2h.set(key, rows)
    } else if (!result.opponentId) {
      const rows = fields.get(result.eventId) ?? []
      rows.push(result)
      fields.set(result.eventId, rows)
    }
  }

  const timeline: TimelineItem[] = []
  for (const [key, rows] of h2h) {
    const date = [...rows].sort((a, b) => a.eventDate.localeCompare(b.eventDate))[0].eventDate
    timeline.push({ date, key, kind: 'h2h', rows })
  }
  for (const [key, rows] of fields) {
    const date = [...rows].sort((a, b) => a.eventDate.localeCompare(b.eventDate))[0].eventDate
    timeline.push({ date, key: `field|${key}`, kind: 'field', rows })
  }
  timeline.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key))

  for (const item of timeline) {
    if (item.kind === 'h2h') {
      const canonical = [...item.rows].sort((a, b) => a.id.localeCompare(b.id))[0]
      const person = canonical.personId
      const opponent = canonical.opponentId as string
      const stated = explicitOutcome(canonical)
      const outcome = stated ?? (canonical.position === 1 ? 1 : canonical.position != null && canonical.position > 1 ? 0 : 0.5)
      const personBefore = rating(person)
      const opponentBefore = rating(opponent)
      const k = kFor(canonical.eventTier, config.elo.kFactor)
      const expected = expectedScore(personBefore, opponentBefore, config.elo.scale)
      elo.set(person, personBefore + k * (outcome - expected))
      elo.set(opponent, opponentBefore + k * (1 - outcome - (1 - expected)))

      const rowFor = (id: string) => item.rows.find((row) => row.personId === id)
      const push = (id: string, ownOutcome: number, otherElo: number) => {
        const row = rowFor(id)
        samples.push({
          personId: id,
          date: canonical.eventDate,
          tier: clampTier(canonical.eventTier),
          outcome: ownOutcome,
          opposition: otherElo / config.elo.initial,
          score: row?.score ?? null,
          official: row?.officialPercentile ?? null,
        })
      }
      push(person, outcome, opponentBefore)
      push(opponent, outcome === 0.5 ? 0.5 : 1 - outcome, personBefore)
    } else {
      const unique = new Map<string, EngineResult>()
      for (const row of [...item.rows].sort((a, b) => a.id.localeCompare(b.id))) {
        if (!unique.has(row.personId)) unique.set(row.personId, row)
      }
      const rows = [...unique.values()]
      const fieldSize = rows.length
      const before = new Map(rows.map((row) => [row.personId, rating(row.personId)]))
      for (const row of rows) {
        const others = rows.filter((candidate) => candidate.personId !== row.personId)
        const mean =
          others.length === 0
            ? null
            : others.reduce((sum, candidate) => sum + (before.get(candidate.personId) ?? config.elo.initial), 0) /
              others.length
        const outcome =
          fieldSize <= 1
            ? 1
            : (fieldSize - Math.min(fieldSize, Math.max(1, row.position ?? fieldSize))) / (fieldSize - 1)
        if (mean != null) {
          const own = before.get(row.personId) ?? config.elo.initial
          const k = kFor(row.eventTier, config.elo.kFactor)
          elo.set(row.personId, own + k * (outcome - expectedScore(own, mean, config.elo.scale)))
        }
        samples.push({
          personId: row.personId,
          date: row.eventDate,
          tier: clampTier(row.eventTier),
          outcome,
          opposition: mean == null ? null : mean / config.elo.initial,
          score: row.score ?? null,
          official: row.officialPercentile ?? null,
        })
      }
    }
  }

  const byPerson = new Map<string, Sample[]>()
  for (const sample of samples) {
    const list = byPerson.get(sample.personId) ?? []
    list.push(sample)
    byPerson.set(sample.personId, list)
  }
  for (const [id, ratingValue] of elo) {
    if (!byPerson.has(id)) byPerson.set(id, [])
    void ratingValue
  }
  return byPerson
}

function finishElo(config: ScoringConfig, results: EngineResult[], asOf: string): Map<string, number> {
  const windowDays = monthsToDays(config.windowMonths)
  const inWindow = results.filter((result) => {
    if (!countsForScoring(result, asOf)) return false
    return daysBetween(result.eventDate, asOf) <= windowDays
  })
  const elo = new Map<string, number>()
  const rating = (id: string) => elo.get(id) ?? config.elo.initial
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
  const timeline: { date: string; key: string; apply: () => void }[] = []
  for (const [key, rows] of h2h) {
    const canonical = [...rows].sort((a, b) => a.id.localeCompare(b.id))[0]
    timeline.push({
      date: canonical.eventDate,
      key,
      apply: () => {
        const person = canonical.personId
        const opponent = canonical.opponentId as string
        const stated = explicitOutcome(canonical)
        const outcome =
          stated ?? (canonical.position === 1 ? 1 : canonical.position != null && canonical.position > 1 ? 0 : 0.5)
        const personBefore = rating(person)
        const opponentBefore = rating(opponent)
        const k = kFor(canonical.eventTier, config.elo.kFactor)
        const expected = expectedScore(personBefore, opponentBefore, config.elo.scale)
        elo.set(person, personBefore + k * (outcome - expected))
        elo.set(opponent, opponentBefore + k * (1 - outcome - (1 - expected)))
      },
    })
  }
  for (const [key, rows] of fields) {
    const date = [...rows].sort((a, b) => a.eventDate.localeCompare(b.eventDate))[0].eventDate
    timeline.push({
      date,
      key: `field|${key}`,
      apply: () => {
        const unique = new Map<string, EngineResult>()
        for (const row of [...rows].sort((a, b) => a.id.localeCompare(b.id))) {
          if (!unique.has(row.personId)) unique.set(row.personId, row)
        }
        const list = [...unique.values()]
        const before = new Map(list.map((row) => [row.personId, rating(row.personId)]))
        const fieldSize = list.length
        for (const row of list) {
          const others = list.filter((candidate) => candidate.personId !== row.personId)
          if (others.length === 0) continue
          const mean = others.reduce((sum, candidate) => sum + (before.get(candidate.personId) ?? 0), 0) / others.length
          const outcome = (fieldSize - Math.min(fieldSize, Math.max(1, row.position ?? fieldSize))) / (fieldSize - 1)
          const own = before.get(row.personId) ?? config.elo.initial
          const k = kFor(row.eventTier, config.elo.kFactor)
          elo.set(row.personId, own + k * (outcome - expectedScore(own, mean, config.elo.scale)))
        }
      },
    })
  }
  timeline.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key))
  for (const item of timeline) item.apply()
  return elo
}

function accumulate(points: { value: number; weight: number }[], mode: 'sum' | 'mean'): number | null {
  let weight = 0
  let total = 0
  for (const point of points) {
    if (!Number.isFinite(point.value) || point.weight <= 0) continue
    weight += point.weight
    total += point.value * point.weight
  }
  if (weight === 0) return null
  return mode === 'sum' ? total : total / weight
}

function movementLabel(movement: number | null, rank: number | null, hadPrevious: boolean): MovementLabel {
  if (rank == null) return 'unranked'
  if (!hadPrevious) return 'new'
  if (movement == null || movement === 0) return 'unchanged'
  return movement > 0 ? 'up' : 'down'
}

function assignRanks(rows: EngineRow[]): void {
  const ranked = rows.filter((row) => row.list === 'ranked' && row.score != null)
  ranked.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.personId.localeCompare(b.personId))
  for (let index = 0; index < ranked.length; index += 1) {
    if (index > 0 && ranked[index].score === ranked[index - 1].score) {
      ranked[index].rank = ranked[index - 1].rank
    } else {
      ranked[index].rank = index + 1
    }
  }
}

function normalise(values: Map<string, number>): Map<string, number> {
  const entries = [...values.entries()]
  const out = new Map<string, number>()
  if (entries.length === 0) return out
  const nums = entries.map(([, value]) => value)
  const min = Math.min(...nums)
  const max = Math.max(...nums)
  for (const [id, value] of entries) {
    out.set(id, max === min ? 50 : ((value - min) / (max - min)) * 100)
  }
  return out
}

type Working = {
  person: EnginePerson
  facts: PersonFacts
  list: EngineRow['list']
}

function factsFor(
  config: ScoringConfig,
  person: EnginePerson,
  results: EngineResult[],
  samples: Sample[],
  elo: number | null,
  asOf: string,
): PersonFacts {
  const own = results.filter(
    (result) => countsForScoring(result, asOf) && (result.personId === person.id || result.opponentId === person.id),
  )
  const last = own.map((result) => result.eventDate).sort().at(-1) ?? null
  const recentDays = monthsToDays(config.recentActivityMonths)
  return {
    samples,
    elo,
    resultCount: samples.length,
    recentResultCount: samples.filter((sample) => daysBetween(sample.date, asOf) <= recentDays).length,
    lastResultDate: last,
  }
}

function classify(config: ScoringConfig, person: EnginePerson, facts: PersonFacts, asOf: string, coverage: number): EngineRow['list'] | 'omit' | 'retired' {
  if (person.status === 'retired') return 'retired'
  const stale =
    facts.lastResultDate == null ||
    daysBetween(facts.lastResultDate, asOf) > monthsToDays(config.inactiveMonths)
  if (person.status === 'inactive' || (facts.resultCount === 0 && stale)) {
    return facts.lastResultDate ? 'inactive' : 'omit'
  }
  if (facts.resultCount === 0) return 'omit'
  const short =
    facts.resultCount < config.minActivity ||
    facts.recentResultCount < config.minRecentActivity ||
    coverage < config.minCoverage
  return short ? 'provisional' : 'ranked'
}

function scoreOnce(input: ScoreInput): EngineRow[] {
  const { config, asOf } = input
  const halfLifeDays = monthsToDays(config.decayHalfLifeMonths)
  const extended = usesExtensions(config) ? replayRatings(config, input.results, asOf) : null
  const sampleMap = extended ? extended.byPerson : buildSamples(config, input.results, asOf)
  const elo = extended ? extended.elo : finishElo(config, input.results, asOf)

  const workings: Working[] = []
  for (const person of input.people) {
    if (person.status === 'retired') continue
    const samples = sampleMap.get(person.id) ?? []
    const rating = elo.has(person.id) ? (elo.get(person.id) as number) : null
    const facts = factsFor(config, person, input.results, samples, rating, asOf)
    workings.push({ person, facts, list: 'provisional' })
  }

  const raw = new Map<string, Map<string, number | null>>()
  for (const working of workings) {
    const components = new Map<string, number | null>()
    for (const spec of config.inputs) {
      components.set(spec.key, componentRaw(spec, working.facts, halfLifeDays, asOf, config.elo.initial))
    }
    raw.set(working.person.id, components)
  }

  const coverageOf = (id: string) => {
    const components = raw.get(id)
    if (!components) return 0
    const total = config.inputs.reduce((sum, spec) => sum + spec.weight, 0)
    const present = config.inputs.reduce((sum, spec) => sum + (components.get(spec.key) == null ? 0 : spec.weight), 0)
    return total === 0 ? 0 : present / total
  }

  const activeIds = new Set<string>()
  for (const working of workings) {
    const list = classify(config, working.person, working.facts, asOf, coverageOf(working.person.id))
    if (list === 'omit' || list === 'retired') {
      working.list = 'inactive'
      continue
    }
    working.list = list
    if (list === 'ranked' || list === 'provisional') activeIds.add(working.person.id)
  }

  const normalised = new Map<string, Map<string, number>>()
  for (const spec of config.inputs) {
    const values = new Map<string, number>()
    for (const id of activeIds) {
      const value = raw.get(id)?.get(spec.key)
      if (value != null) values.set(id, value)
    }
    normalised.set(spec.key, normalise(values))
  }

  const rows: EngineRow[] = []
  for (const working of workings) {
    const listKind = classify(config, working.person, working.facts, asOf, coverageOf(working.person.id))
    if (listKind === 'omit' || listKind === 'retired') continue
    const components = config.inputs.map((spec) => {
      const value = raw.get(working.person.id)?.get(spec.key) ?? null
      return {
        key: spec.key,
        label: spec.label,
        raw: value,
        normalised: value == null ? null : (normalised.get(spec.key)?.get(working.person.id) ?? null),
      }
    })
    const present = components.filter((component) => component.normalised != null)
    const presentWeight = config.inputs
      .filter((spec) => present.some((component) => component.key === spec.key))
      .reduce((sum, spec) => sum + spec.weight, 0)
    let score: number | null = null
    if (presentWeight > 0 && listKind !== 'inactive') {
      const total = config.inputs.reduce((sum, spec) => {
        const component = present.find((item) => item.key === spec.key)
        return sum + (component?.normalised ?? 0) * (component ? spec.weight : 0)
      }, 0)
      score = roundScore(total / presentWeight)
    }
    rows.push({
      personId: working.person.id,
      list: listKind,
      rank: null,
      score,
      movement: null,
      movementLabel: 'unranked',
      resultCount: working.facts.resultCount,
      recentResultCount: working.facts.recentResultCount,
      coverage: coverageOf(working.person.id),
      excludedInputs: components.filter((component) => component.raw == null).map((component) => component.label),
      components,
      elo: working.facts.elo,
      ratingDeviation: extended?.bands.get(working.person.id)?.rd ?? null,
      ratingLow: extended?.bands.get(working.person.id)?.low ?? null,
      ratingHigh: extended?.bands.get(working.person.id)?.high ?? null,
      rankLow: null,
      rankHigh: null,
      lastResultDate: working.facts.lastResultDate,
    })
  }

  assignRanks(rows)
  const listOrder = { ranked: 0, provisional: 1, inactive: 2 }
  rows.sort((a, b) => {
    if (a.list !== b.list) return listOrder[a.list] - listOrder[b.list]
    if (a.rank != null && b.rank != null && a.rank !== b.rank) return a.rank - b.rank
    if (a.score != null && b.score != null && a.score !== b.score) return b.score - a.score
    return a.personId.localeCompare(b.personId)
  })
  return rows
}

function componentRaw(
  input: ScoringInput,
  facts: PersonFacts,
  halfLifeDays: number,
  asOf: string,
  initial: number,
): number | null {
  const samples = facts.samples.filter((sample) => input.minTier === undefined || sample.tier >= input.minTier)
  const combine = (mode: 'sum' | 'mean', pick: (sample: Sample) => number | null) =>
    accumulate(
      samples.flatMap((sample) => {
        const value = pick(sample)
        if (value == null) return []
        return [{ value, weight: recencyWeight(daysBetween(sample.date, asOf), halfLifeDays) }]
      }),
      mode,
    )

  switch (input.block) {
    case 'live_rating':
      return facts.elo == null ? null : facts.elo / initial
    case 'recent_results':
      return combine('sum', (sample) => (0.25 + 0.75 * sample.outcome) * (sample.opposition ?? 1) * (sample.tier / 5))
    case 'strength_of_opposition':
      return combine('sum', (sample) => (sample.opposition == null ? null : sample.outcome * sample.opposition * (sample.tier / 5)))
    case 'big_event':
      return combine('sum', (sample) => (0.25 + 0.75 * sample.outcome) * (sample.opposition ?? 1) * (sample.tier / 5))
    case 'consistency':
      return combine('mean', (sample) => (sample.outcome >= 0.5 ? 1 : 0))
    case 'category_specific':
      return combine('sum', (sample) => sample.score)
    case 'official_ranking':
      return combine('mean', (sample) => sample.official)
    default:
      return null
  }
}

function scaleHalfLife(config: ScoringConfig, factor: number): ScoringConfig {
  return { ...config, decayHalfLifeMonths: config.decayHalfLifeMonths * factor }
}

function skewWeights(config: ScoringConfig): ScoringConfig {
  return {
    ...config,
    inputs: config.inputs.map((spec, index) => ({
      ...spec,
      weight: spec.weight * (index % 2 === 0 ? 1.1 : 0.9),
    })),
  }
}

function applyMovement(rows: EngineRow[], previous: Record<string, number>): void {
  const hasPrevious = Object.keys(previous).length > 0
  for (const row of rows) {
    if (row.rank == null) {
      row.movement = null
      row.movementLabel = 'unranked'
      continue
    }
    const prior = previous[row.personId]
    if (!hasPrevious || prior == null) {
      row.movement = null
      row.movementLabel = 'new'
      continue
    }
    row.movement = prior - row.rank
    row.movementLabel = movementLabel(row.movement, row.rank, true)
  }
}

export function scoreCategory(input: ScoreInput): ScoreOutput {
  const rows = scoreOnce(input)
  const variants = [
    scoreOnce({ ...input, config: scaleHalfLife(input.config, 0.8), previousRanks: undefined }),
    scoreOnce({ ...input, config: scaleHalfLife(input.config, 1.2), previousRanks: undefined }),
    scoreOnce({ ...input, config: skewWeights(input.config), previousRanks: undefined }),
  ]
  for (const row of rows) {
    if (row.rank == null) continue
    const ranks = [row.rank]
    for (const variant of variants) {
      const match = variant.find((candidate) => candidate.personId === row.personId && candidate.rank != null)
      if (match?.rank != null) ranks.push(match.rank)
    }
    row.rankLow = Math.min(...ranks)
    row.rankHigh = Math.max(...ranks)
  }
  applyMovement(rows, input.previousRanks ?? {})
  const take = (list: EngineRow['list']) => rows.filter((row) => row.list === list)
  return {
    asOf: input.asOf,
    version: input.config.version,
    status: input.config.status,
    ranked: take('ranked'),
    provisional: take('provisional'),
    inactive: take('inactive'),
  }
}

/** Exported for tests that want the half-life in isolation. */
export { recencyWeight }
