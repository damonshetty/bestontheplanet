const FLOOR = 1e-15

export function softmax(scores: number[]): number[] {
  const peak = Math.max(...scores)
  const shifted = scores.map((score) => Math.exp(score - peak))
  const total = shifted.reduce((sum, value) => sum + value, 0)
  return shifted.map((value) => value / total)
}

export function normalizeProbabilities(values: number[]): number[] {
  if (values.length === 0) throw new Error('A probability vector needs at least one outcome.')
  const clipped = values.map((value) => {
    if (!Number.isFinite(value)) throw new Error('Probabilities must be finite.')
    return Math.max(value, 0)
  })
  const total = clipped.reduce((sum, value) => sum + value, 0)
  if (total <= 0) return clipped.map(() => 1 / clipped.length)
  return clipped.map((value) => value / total)
}

export function assertProbabilityVector(values: number[], classes = 3): void {
  if (values.length !== classes) throw new Error(`Expected ${classes} probabilities.`)
  const total = values.reduce((sum, value) => sum + value, 0)
  if (Math.abs(total - 1) > 1e-8) throw new Error('Probabilities must sum to 1.')
  if (values.some((value) => !(value > 0 && value < 1))) throw new Error('Each probability must sit strictly inside (0, 1).')
}

export function clipProbability(value: number): number {
  return Math.min(1 - FLOOR, Math.max(FLOOR, value))
}

export function temperatureScale(probabilities: number[], temperature: number): number[] {
  const safe = Math.max(temperature, 1e-3)
  return softmax(probabilities.map((value) => Math.log(clipProbability(value)) / safe))
}

export function logLossOf(probabilities: number[], actual: number): number {
  return -Math.log(clipProbability(probabilities[actual] ?? 0))
}

export function meanLogLoss(rows: { probabilities: number[]; actual: number }[]): number {
  if (rows.length === 0) throw new Error('Log loss needs at least one row.')
  return rows.reduce((sum, row) => sum + logLossOf(row.probabilities, row.actual), 0) / rows.length
}

/** Chess labels on the study rows are White, draw, Black. Ordered models use Black < draw < White. */
export function toOrderedLabel(actual: number): number {
  if (actual === 2) return 0
  if (actual === 1) return 1
  if (actual === 0) return 2
  throw new Error('Chess outcome index must be 0, 1 or 2.')
}

export function fromOrderedProbabilities(ordered: number[]): number[] {
  if (ordered.length !== 3) throw new Error('Ordered chess probabilities need three outcomes.')
  return [ordered[2], ordered[1], ordered[0]]
}
