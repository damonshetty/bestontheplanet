import {
  CONFIG_STATUSES,
  INPUT_BLOCKS,
  type ConfigStatus,
  type InputBlock,
  type ScoringConfig,
  type ScoringInput,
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

  return {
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
}

export function draftElo(): ScoringConfig['elo'] {
  return { initial: 1500, kFactor: 24, scale: 400 }
}
