import { softmax } from './probs'
import { mulberry32 } from './rng'

export type MlpFit = {
  seed: number
  hidden: number
  inputWeights: number[][]
  hiddenBias: number[]
  outputWeights: number[][]
  outputBias: number[]
  epochs: number
}

export type MlpOptions = {
  hidden?: number
  epochs?: number
  learningRate?: number
  l2?: number
  seed?: number
}

const DEFAULTS = {
  hidden: 8,
  epochs: 220,
  learningRate: 0.08,
  l2: 0.001,
  seed: 20261027,
}

function tanh(value: number): number {
  if (value > 20) return 1
  if (value < -20) return -1
  const exp = Math.exp(2 * value)
  return (exp - 1) / (exp + 1)
}

function initMatrix(rows: number, cols: number, random: () => number, scale: number): number[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => (random() * 2 - 1) * scale))
}

function forward(fit: Pick<MlpFit, 'inputWeights' | 'hiddenBias' | 'outputWeights' | 'outputBias'>, features: number[]) {
  const hidden = fit.hiddenBias.map((bias, unit) => {
    let sum = bias
    for (let index = 0; index < features.length; index += 1) sum += fit.inputWeights[unit][index] * features[index]
    return tanh(sum)
  })
  const logits = fit.outputBias.map((bias, label) => {
    let sum = bias
    for (let unit = 0; unit < hidden.length; unit += 1) sum += fit.outputWeights[label][unit] * hidden[unit]
    return sum
  })
  return { hidden, probabilities: softmax(logits) }
}

/**
 * One hidden layer, tanh, softmax. Weights start from a fixed seed and full-batch
 * gradient descent keeps the fit deterministic.
 */
export function fitMlp(rows: { x: number[]; y: number }[], classes: number, options?: MlpOptions): MlpFit {
  if (rows.length === 0) throw new Error('MLP training has no rows.')
  const width = rows[0].x.length
  const hidden = options?.hidden ?? DEFAULTS.hidden
  const epochs = options?.epochs ?? DEFAULTS.epochs
  const learningRate = options?.learningRate ?? DEFAULTS.learningRate
  const l2 = options?.l2 ?? DEFAULTS.l2
  const seed = options?.seed ?? DEFAULTS.seed
  const random = mulberry32(seed)
  const fit: MlpFit = {
    seed,
    hidden,
    inputWeights: initMatrix(hidden, width, random, Math.sqrt(2 / Math.max(width, 1))),
    hiddenBias: new Array<number>(hidden).fill(0),
    outputWeights: initMatrix(classes, hidden, random, Math.sqrt(2 / hidden)),
    outputBias: new Array<number>(classes).fill(0),
    epochs,
  }
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const inputGrad = fit.inputWeights.map((row) => row.map(() => 0))
    const hiddenBiasGrad = fit.hiddenBias.map(() => 0)
    const outputGrad = fit.outputWeights.map((row) => row.map(() => 0))
    const outputBiasGrad = fit.outputBias.map(() => 0)
    for (const row of rows) {
      const { hidden: activations, probabilities } = forward(fit, row.x)
      const outputDelta = probabilities.map((probability, label) => probability - (row.y === label ? 1 : 0))
      const hiddenDelta = activations.map((activation, unit) => {
        let sum = 0
        for (let label = 0; label < classes; label += 1) sum += outputDelta[label] * fit.outputWeights[label][unit]
        return sum * (1 - activation * activation)
      })
      for (let label = 0; label < classes; label += 1) {
        outputBiasGrad[label] += outputDelta[label]
        for (let unit = 0; unit < hidden; unit += 1) outputGrad[label][unit] += outputDelta[label] * activations[unit]
      }
      for (let unit = 0; unit < hidden; unit += 1) {
        hiddenBiasGrad[unit] += hiddenDelta[unit]
        for (let index = 0; index < width; index += 1) inputGrad[unit][index] += hiddenDelta[unit] * row.x[index]
      }
    }
    const scale = learningRate / rows.length
    for (let unit = 0; unit < hidden; unit += 1) {
      fit.hiddenBias[unit] -= scale * (hiddenBiasGrad[unit] + l2 * fit.hiddenBias[unit] * rows.length)
      for (let index = 0; index < width; index += 1) {
        fit.inputWeights[unit][index] -= scale * (inputGrad[unit][index] + l2 * fit.inputWeights[unit][index] * rows.length)
      }
    }
    for (let label = 0; label < classes; label += 1) {
      fit.outputBias[label] -= scale * (outputBiasGrad[label] + l2 * fit.outputBias[label] * rows.length)
      for (let unit = 0; unit < hidden; unit += 1) {
        fit.outputWeights[label][unit] -= scale * (outputGrad[label][unit] + l2 * fit.outputWeights[label][unit] * rows.length)
      }
    }
  }
  return fit
}

export function predictMlp(fit: MlpFit, features: number[]): number[] {
  return forward(fit, features).probabilities
}
