import {
  ADAPTER_KINDS,
  CHESS_TIME_CONTROLS,
  CONFIG_STATUSES,
  CRICKET_FORMATS,
  CRICKET_ROLES,
  INPUT_BLOCKS,
  type AdapterKind,
  type ChessTimeControl,
  type ConfigStatus,
  type ForecastConfig,
  type InputBlock,
  type MarginConfig,
  type ScoringConfig,
  type ScoringInput,
  type SportAdapter,
  type UncertaintyConfig,
} from './types'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requiredNumber(source: Record<string, unknown>, key: string, min: number): number {
  const value = source[key]
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min) {
    throw new Error(`Scoring config "${key}" must be a number of at least ${min}.`)
  }
  return value
}

function requiredString(source: Record<string, unknown>, key: string): string {
  const value = source[key]
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Scoring config "${key}" must be a non-empty string.`)
  }
  return value.trim()
}

function parseInput(value: unknown, index: number): ScoringInput {
  if (!isRecord(value)) {
    throw new Error(`Scoring input ${index + 1} must be an object.`)
  }
  const block = value.block
  if (typeof block !== 'string' || !INPUT_BLOCKS.includes(block as InputBlock)) {
    throw new Error(`Scoring input ${index + 1} has an unknown building block.`)
  }
  const weight = value.weight
  if (typeof weight !== 'number' || !Number.isFinite(weight) || weight <= 0) {
    throw new Error(`Scoring input ${index + 1} needs a weight above zero.`)
  }
  const input: ScoringInput = {
    key: requiredString(value, 'key'),
    label: requiredString(value, 'label'),
    block: block as InputBlock,
    weight,
  }
  if (value.minTier !== undefined) {
    if (typeof value.minTier !== 'number' || value.minTier < 1 || value.minTier > 5) {
      throw new Error(`Scoring input ${index + 1} minTier must be from 1 to 5.`)
    }
    input.minTier = value.minTier
  }
  return input
}

export function parseScoringConfig(value: unknown): ScoringConfig {
  if (!isRecord(value)) {
    throw new Error('Scoring config must be a JSON object.')
  }
  const status = value.status
  if (typeof status !== 'string' || !CONFIG_STATUSES.includes(status as ConfigStatus)) {
    throw new Error('Scoring config status must be draft, approved, published or retired.')
  }
  if (!Array.isArray(value.inputs) || value.inputs.length === 0) {
    throw new Error('Scoring config needs at least one input.')
  }
  const inputs = value.inputs.map(parseInput)
  const keys = new Set<string>()
  for (const input of inputs) {
    if (keys.has(input.key)) throw new Error(`Duplicate scoring input "${input.key}".`)
    keys.add(input.key)
  }
  const elo = value.elo
  if (!isRecord(elo)) throw new Error('Scoring config needs an elo object.')
  const eventTiers = Array.isArray(value.eventTiers)
    ? value.eventTiers.map((tier, index) => {
        if (!isRecord(tier)) throw new Error(`Event tier ${index + 1} must be an object.`)
        return {
          tier: requiredNumber(tier, 'tier', 1),
          label: requiredString(tier, 'label'),
        }
      })
    : []
  const notes = Array.isArray(value.notes)
    ? value.notes.filter((note): note is string => typeof note === 'string' && note.trim() !== '')
    : []

  const parsed: ScoringConfig = {
    version: requiredString(value, 'version'),
    status: status as ConfigStatus,
    windowMonths: requiredNumber(value, 'windowMonths', 1),
    decayHalfLifeMonths: requiredNumber(value, 'decayHalfLifeMonths', 0.1),
    minActivity: requiredNumber(value, 'minActivity', 0),
    minRecentActivity: requiredNumber(value, 'minRecentActivity', 0),
    recentActivityMonths: requiredNumber(value, 'recentActivityMonths', 0),
    inactiveMonths: requiredNumber(value, 'inactiveMonths', 0),
    minCoverage: requiredNumber(value, 'minCoverage', 0),
    elo: {
      initial: requiredNumber(elo, 'initial', 1),
      kFactor: requiredNumber(elo, 'kFactor', 1),
      scale: requiredNumber(elo, 'scale', 1),
    },
    inputs,
    eventTiers,
    notes,
  }
  const uncertainty = parseUncertainty(value.uncertainty)
  const marginOfVictory = parseMargin(value.marginOfVictory)
  const adapter = parseAdapter(value.adapter)
  const forecast = parseForecast(value.forecast)
  if (uncertainty) parsed.uncertainty = uncertainty
  if (marginOfVictory) parsed.marginOfVictory = marginOfVictory
  if (adapter) parsed.adapter = adapter
  if (forecast) parsed.forecast = forecast
  return parsed
}

function parseUncertainty(value: unknown): UncertaintyConfig | undefined {
  if (value == null) return undefined
  if (!isRecord(value)) throw new Error('Scoring config "uncertainty" must be an object.')
  const uncertainty = {
    initialDeviation: requiredNumber(value, 'initialDeviation', 1),
    minDeviation: requiredNumber(value, 'minDeviation', 0),
    maxDeviation: requiredNumber(value, 'maxDeviation', 1),
    volatility: requiredNumber(value, 'volatility', 0.0001),
    tau: requiredNumber(value, 'tau', 0.01),
    ratingPeriodDays: requiredNumber(value, 'ratingPeriodDays', 1),
  }
  if (uncertainty.minDeviation > uncertainty.maxDeviation) {
    throw new Error('Scoring config uncertainty minDeviation cannot exceed maxDeviation.')
  }
  return uncertainty
}

function parseMargin(value: unknown): MarginConfig | undefined {
  if (value == null) return undefined
  if (!isRecord(value)) throw new Error('Scoring config "marginOfVictory" must be an object.')
  if (typeof value.enabled !== 'boolean') throw new Error('Scoring config marginOfVictory.enabled must be true or false.')
  return {
    enabled: value.enabled,
    alpha: requiredNumber(value, 'alpha', 0),
    cap: requiredNumber(value, 'cap', 1),
  }
}

function parseWeightMap<Key extends string>(value: unknown, keys: readonly Key[], label: string): Partial<Record<Key, number>> {
  if (!isRecord(value)) throw new Error(`Scoring config adapter.${label} must be an object.`)
  const weights: Partial<Record<Key, number>> = {}
  for (const key of keys) {
    if (value[key] === undefined) continue
    weights[key] = requiredNumber(value, key, 0)
  }
  return weights
}

function parseAdapter(value: unknown): SportAdapter | undefined {
  if (value == null) return undefined
  if (!isRecord(value)) throw new Error('Scoring config "adapter" must be an object.')
  const kind = value.kind
  if (typeof kind !== 'string' || !ADAPTER_KINDS.includes(kind as AdapterKind)) {
    throw new Error('Scoring config adapter.kind is not a known sport adapter.')
  }
  const adapter: SportAdapter = { kind: kind as AdapterKind }
  if (value.model !== undefined) {
    if (value.model !== 'pairwise' && value.model !== 'plackett-luce') {
      throw new Error('Scoring config adapter.model must be pairwise or plackett-luce.')
    }
    adapter.model = value.model
  }
  if (value.formatWeights !== undefined) {
    adapter.formatWeights = parseWeightMap(value.formatWeights, CRICKET_FORMATS, 'formatWeights')
  }
  if (value.roleWeights !== undefined) {
    adapter.roleWeights = parseWeightMap(value.roleWeights, CRICKET_ROLES, 'roleWeights')
  }
  if (value.timeControlWeights !== undefined) {
    adapter.timeControlWeights = parseWeightMap(value.timeControlWeights, CHESS_TIME_CONTROLS, 'timeControlWeights')
  }
  if (value.drawNu !== undefined) {
    adapter.drawNu = parseWeightMap<ChessTimeControl>(value.drawNu, CHESS_TIME_CONTROLS, 'drawNu')
  }
  return adapter
}

function optionalBoolean(source: Record<string, unknown>, key: string): boolean | undefined {
  if (source[key] === undefined) return undefined
  if (typeof source[key] !== 'boolean') {
    throw new Error(`Scoring config forecast.${key} must be true or false.`)
  }
  return source[key]
}

function parseForecast(value: unknown): ForecastConfig | undefined {
  if (value == null) return undefined
  if (!isRecord(value)) throw new Error('Scoring config "forecast" must be an object.')
  const forecast: ForecastConfig = { recentWeightFactor: requiredNumber(value, 'recentWeightFactor', 0.01) }
  const separateFormatRatings = optionalBoolean(value, 'separateFormatRatings')
  const cricketContext = optionalBoolean(value, 'cricketContext')
  const chessContext = optionalBoolean(value, 'chessContext')
  const cricketStudy = optionalStudy(value, 'cricketStudy')
  if (separateFormatRatings !== undefined) forecast.separateFormatRatings = separateFormatRatings
  if (value.formatPriorGames !== undefined) forecast.formatPriorGames = requiredNumber(value, 'formatPriorGames', 0)
  if (cricketContext !== undefined) forecast.cricketContext = cricketContext
  if (chessContext !== undefined) forecast.chessContext = chessContext
  if (cricketStudy !== undefined) forecast.cricketStudy = cricketStudy
  return forecast
}

const CRICKET_STUDIES = ['level', 'gap', 'venue'] as const

function optionalStudy(source: Record<string, unknown>, key: string): 'level' | 'gap' | 'venue' | undefined {
  if (source[key] === undefined) return undefined
  if (typeof source[key] !== 'string' || !CRICKET_STUDIES.includes(source[key] as 'level')) {
    throw new Error(`Scoring config forecast.${key} must be level, gap, or venue.`)
  }
  return source[key] as 'level' | 'gap' | 'venue'
}

/** True when the 0.2.0 replay should replace the original Elo-only update. */
export function usesExtensions(config: ScoringConfig): boolean {
  if (config.uncertainty) return true
  if (config.marginOfVictory?.enabled) return true
  if (config.adapter && config.adapter.kind !== 'generic') return true
  return false
}

export function draftElo(): ScoringConfig['elo'] {
  return { initial: 1500, kFactor: 24, scale: 400 }
}
