export type ProbabilityRow = {
  /** Probability placed on the outcome that happened, or on the favourite for calibration. */
  predicted: number
  hit: number
}

export type CalibrationBucket = {
  label: string
  lower: number
  upper: number
  count: number
  meanPredicted: number | null
  observed: number | null
}

export type AggregateMetrics = {
  counted: number
  accuracy: number | null
  brier: number | null
  logLoss: number | null
  calibration: CalibrationBucket[]
}

const FLOOR = 1e-15

/** Multiclass Brier score. Perfect is 0. A coin-flip two-way forecast is 0.5. */
export function multiclassBrier(probabilities: number[], actualIndex: number): number {
  return probabilities.reduce((sum, probability, index) => {
    const outcome = index === actualIndex ? 1 : 0
    return sum + (probability - outcome) ** 2
  }, 0)
}

/** Natural-log loss of the probability on the actual outcome. Perfect is 0. */
export function logLoss(probabilities: number[], actualIndex: number): number {
  const probability = probabilities[actualIndex] ?? 0
  return -Math.log(Math.min(1, Math.max(probability, FLOOR)))
}

/**
 * 1 when a unique highest probability is the actual outcome.
 * A tie for the highest probability is not counted as a pick.
 */
export function soleAccuracy(probabilities: number[], actualIndex: number): number {
  if (probabilities.length === 0) return 0
  let best = -Infinity
  let leaders = 0
  for (const probability of probabilities) {
    if (probability > best + 1e-12) {
      best = probability
      leaders = 1
    } else if (Math.abs(probability - best) <= 1e-12) {
      leaders += 1
    }
  }
  if (leaders !== 1) return 0
  return Math.abs((probabilities[actualIndex] ?? -1) - best) <= 1e-12 ? 1 : 0
}

export function probabilityBucket(probability: number): { label: string; lower: number; upper: number } {
  const clamped = Math.min(0.999999, Math.max(0, probability))
  const lower = Math.floor(clamped * 10) / 10
  const upper = Math.round((lower + 0.1) * 10) / 10
  return { label: `${lower.toFixed(1)}–${upper.toFixed(1)}`, lower, upper }
}

export function calibrationBuckets(rows: ProbabilityRow[], bins = 10): CalibrationBucket[] {
  const buckets: CalibrationBucket[] = []
  for (let index = 0; index < bins; index += 1) {
    const lower = index / bins
    const upper = (index + 1) / bins
    buckets.push({
      label: `${lower.toFixed(1)}–${upper.toFixed(1)}`,
      lower,
      upper,
      count: 0,
      meanPredicted: null,
      observed: null,
    })
  }
  const sums = buckets.map(() => ({ predicted: 0, hit: 0 }))
  for (const row of rows) {
    const index = Math.min(bins - 1, Math.max(0, Math.floor(row.predicted * bins)))
    buckets[index].count += 1
    sums[index].predicted += row.predicted
    sums[index].hit += row.hit
  }
  for (let index = 0; index < buckets.length; index += 1) {
    if (buckets[index].count === 0) continue
    buckets[index].meanPredicted = sums[index].predicted / buckets[index].count
    buckets[index].observed = sums[index].hit / buckets[index].count
  }
  return buckets
}

export function scoreOutcomes(
  outcomes: { id: string; probability: number }[],
  actualId: string,
): {
  brier: number
  logLoss: number
  correct: boolean
  probabilityOfActual: number
  favouriteId: string
  favouriteProbability: number
  bucket: string
} | null {
  const actualIndex = outcomes.findIndex((outcome) => outcome.id === actualId)
  if (actualIndex < 0 || outcomes.length === 0) return null
  const probabilities = outcomes.map((outcome) => outcome.probability)
  let favouriteIndex = 0
  probabilities.forEach((probability, index) => {
    if (probability > probabilities[favouriteIndex]) favouriteIndex = index
  })
  return {
    brier: multiclassBrier(probabilities, actualIndex),
    logLoss: logLoss(probabilities, actualIndex),
    correct: soleAccuracy(probabilities, actualIndex) === 1,
    probabilityOfActual: probabilities[actualIndex],
    favouriteId: outcomes[favouriteIndex].id,
    favouriteProbability: probabilities[favouriteIndex],
    bucket: probabilityBucket(probabilities[favouriteIndex]).label,
  }
}

export function aggregateMetrics(
  scored: { probabilities: number[]; actualIndex: number }[],
): AggregateMetrics {
  if (scored.length === 0) {
    return { counted: 0, accuracy: null, brier: null, logLoss: null, calibration: calibrationBuckets([]) }
  }
  let brier = 0
  let loss = 0
  let correct = 0
  const calibrationRows: ProbabilityRow[] = []
  for (const row of scored) {
    brier += multiclassBrier(row.probabilities, row.actualIndex)
    loss += logLoss(row.probabilities, row.actualIndex)
    correct += soleAccuracy(row.probabilities, row.actualIndex)
    let best = -Infinity
    let bestIndex = 0
    row.probabilities.forEach((probability, index) => {
      if (probability > best) {
        best = probability
        bestIndex = index
      }
    })
    calibrationRows.push({ predicted: best, hit: bestIndex === row.actualIndex ? 1 : 0 })
  }
  const counted = scored.length
  return {
    counted,
    accuracy: correct / counted,
    brier: brier / counted,
    logLoss: loss / counted,
    calibration: calibrationBuckets(calibrationRows),
  }
}
