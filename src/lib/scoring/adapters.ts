import type { ChessTimeControl, EngineResult, SportAdapter } from './types'

/** Step weight from the sport adapter. Unknown context stays at 1. */
export function adapterWeight(result: EngineResult, adapter: SportAdapter | undefined): number {
  if (!adapter || adapter.kind === 'generic' || adapter.kind === 'snooker' || adapter.kind === 'darts') return 1
  if (adapter.kind === 'formula-1') return 1
  if (adapter.kind === 'cricket') {
    const format = result.cricketFormat ? (adapter.formatWeights?.[result.cricketFormat] ?? 1) : 1
    const role = result.cricketRole ? (adapter.roleWeights?.[result.cricketRole] ?? 1) : 1
    return format * role
  }
  if (adapter.kind === 'chess') {
    const control = result.timeControl
    if (!control) return 1
    return adapter.timeControlWeights?.[control] ?? 1
  }
  return 1
}

export function drawNu(adapter: SportAdapter | undefined, timeControl: ChessTimeControl | null | undefined): number {
  if (!adapter || adapter.kind !== 'chess') return 0
  const control = timeControl ?? 'classical'
  return adapter.drawNu?.[control] ?? 0
}

/**
 * Plackett-Luce gradient for a finishing order, best first.
 * The winner's gradient is positive. Gradients in a race sum to 0.
 */
export function plackettLuceGradients(ratings: number[], scale: number): number[] {
  const gradients = ratings.map(() => 0)
  for (let start = 0; start < ratings.length; start += 1) {
    let sum = 0
    const weights: number[] = []
    for (let index = start; index < ratings.length; index += 1) {
      const weight = 10 ** (ratings[index] / scale)
      weights.push(weight)
      sum += weight
    }
    if (sum <= 0) continue
    for (let index = start; index < ratings.length; index += 1) {
      const probability = weights[index - start] / sum
      gradients[index] += (index === start ? 1 : 0) - probability
    }
  }
  return gradients
}

/** Win probabilities under Plackett-Luce. They sum to 1. */
export function plackettLuceWinProbabilities(ratings: number[], scale: number): number[] {
  const weights = ratings.map((rating) => 10 ** (rating / scale))
  const sum = weights.reduce((total, weight) => total + weight, 0)
  if (sum <= 0) return ratings.map(() => 1 / Math.max(1, ratings.length))
  return weights.map((weight) => weight / sum)
}
