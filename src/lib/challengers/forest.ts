import { meanLogLoss, normalizeProbabilities, temperatureScale } from './probs'
import { mulberry32 } from './rng'
import { fitClassificationTree, predictClassificationTree, type ClassificationTree } from './trees'

export type ForestFit = {
  classes: number
  seed: number
  temperature: number
  trees: ClassificationTree[]
}

export type ForestOptions = {
  trees?: number
  maxDepth?: number
  minLeaf?: number
  seed?: number
}

const DEFAULTS = {
  trees: 36,
  maxDepth: 4,
  minLeaf: 12,
  seed: 20261027,
}

function bootstrap<T>(rows: T[], random: () => number): T[] {
  const sample: T[] = []
  for (let index = 0; index < rows.length; index += 1) {
    sample.push(rows[Math.floor(random() * rows.length)])
  }
  return sample
}

function averageProbabilities(trees: ClassificationTree[], features: number[], classes: number): number[] {
  const total = new Array<number>(classes).fill(0)
  for (const tree of trees) {
    const probabilities = predictClassificationTree(tree, features)
    for (let label = 0; label < classes; label += 1) total[label] += probabilities[label]
  }
  return normalizeProbabilities(total)
}

function fitTemperature(rows: { probabilities: number[]; actual: number }[]): number {
  let best = 1
  let bestLoss = meanLogLoss(rows)
  for (const temperature of [0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5, 1.8, 2.2]) {
    const loss = meanLogLoss(
      rows.map((row) => ({ probabilities: temperatureScale(row.probabilities, temperature), actual: row.actual })),
    )
    if (loss + 1e-12 < bestLoss) {
      best = temperature
      bestLoss = loss
    }
  }
  return best
}

/**
 * Bagged classification trees with a fixed seed. Leaf frequencies are Laplace
 * smoothed, then a temperature is chosen on the training rows only.
 */
export function fitForest(rows: { x: number[]; y: number }[], classes: number, options?: ForestOptions): ForestFit {
  if (rows.length === 0) throw new Error('Random forest training has no rows.')
  const treeCount = options?.trees ?? DEFAULTS.trees
  const seed = options?.seed ?? DEFAULTS.seed
  const random = mulberry32(seed)
  const treeOptions = {
    maxDepth: options?.maxDepth ?? DEFAULTS.maxDepth,
    minLeaf: options?.minLeaf ?? DEFAULTS.minLeaf,
    lambda: 1,
  }
  const trees: ClassificationTree[] = []
  for (let index = 0; index < treeCount; index += 1) {
    trees.push(fitClassificationTree(bootstrap(rows, random), classes, treeOptions))
  }
  const raw = rows.map((row) => ({
    probabilities: averageProbabilities(trees, row.x, classes),
    actual: row.y,
  }))
  return { classes, seed, temperature: fitTemperature(raw), trees }
}

export function predictForest(fit: ForestFit, features: number[]): number[] {
  return temperatureScale(averageProbabilities(fit.trees, features, fit.classes), fit.temperature)
}
