import { normalizeProbabilities, softmax } from './probs'
import { fitRegressionTree, predictRegressionTree, type RegressionTree, type Sample } from './trees'

export type GbdtFit = {
  classes: number
  learningRate: number
  baseScores: number[]
  trees: RegressionTree[][]
  rounds: number
}

export type GbdtOptions = {
  rounds?: number
  learningRate?: number
  maxDepth?: number
  minLeaf?: number
  lambda?: number
}

const DEFAULTS = {
  rounds: 48,
  learningRate: 0.08,
  maxDepth: 3,
  minLeaf: 20,
  lambda: 1,
}

function classFrequency(rows: { y: number }[], classes: number): number[] {
  const counts = new Array<number>(classes).fill(1)
  for (const row of rows) counts[row.y] += 1
  return normalizeProbabilities(counts)
}

function scoresFor(fit: Pick<GbdtFit, 'baseScores' | 'trees' | 'learningRate'>, features: number[], upTo = fit.trees.length): number[] {
  const scores = [...fit.baseScores]
  for (let round = 0; round < upTo; round += 1) {
    for (let label = 0; label < scores.length; label += 1) {
      scores[label] += fit.learningRate * predictRegressionTree(fit.trees[round][label], features)
    }
  }
  return scores
}

/**
 * Shallow multiclass gradient-boosted trees with a softmax objective.
 * Training is deterministic: every feature is considered, and there is no row subsample.
 */
export function fitGbdt(rows: { x: number[]; y: number }[], classes: number, options?: GbdtOptions): GbdtFit {
  if (rows.length === 0) throw new Error('GBDT training has no rows.')
  if (classes < 2) throw new Error('GBDT needs at least two classes.')
  const rounds = options?.rounds ?? DEFAULTS.rounds
  const learningRate = options?.learningRate ?? DEFAULTS.learningRate
  const treeOptions = {
    maxDepth: options?.maxDepth ?? DEFAULTS.maxDepth,
    minLeaf: options?.minLeaf ?? DEFAULTS.minLeaf,
    lambda: options?.lambda ?? DEFAULTS.lambda,
  }
  const prior = classFrequency(rows, classes)
  const baseScores = prior.map((value) => Math.log(value))
  const trees: RegressionTree[][] = []
  const current = rows.map((row) => [...baseScores])
  for (let round = 0; round < rounds; round += 1) {
    const probabilities = current.map((scores) => softmax(scores))
    const roundTrees: RegressionTree[] = []
    for (let label = 0; label < classes; label += 1) {
      const samples: Sample[] = rows.map((row, index) => {
        const probability = probabilities[index][label]
        const target = row.y === label ? 1 : 0
        return {
          x: row.x,
          y: probability - target,
          weight: Math.max(probability * (1 - probability), 1e-6),
        }
      })
      // Trees are fit to the negative gradient stored as `y` above, then the leaf
      // Newton step uses that same residual with the softmax Hessian as weight.
      const tree = fitRegressionTree(
        samples.map((sample) => ({ ...sample, y: sample.y })),
        treeOptions,
      )
      roundTrees.push(tree)
    }
    trees.push(roundTrees)
    for (let index = 0; index < rows.length; index += 1) {
      for (let label = 0; label < classes; label += 1) {
        current[index][label] += learningRate * predictRegressionTree(roundTrees[label], rows[index].x)
      }
    }
  }
  return { classes, learningRate, baseScores, trees, rounds }
}

export function predictGbdt(fit: GbdtFit, features: number[]): number[] {
  return softmax(scoresFor(fit, features))
}
