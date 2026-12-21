import { sigmoid } from './logistic'
import { fromOrderedProbabilities, toOrderedLabel } from './probs'

export type OrderedLogitFit = {
  beta: number[]
  theta0: number
  gap: number
  iterations: number
  converged: boolean
}

const DEFAULT_L2 = 1e-3
const DEFAULT_ITERATIONS = 80
const DEFAULT_TOLERANCE = 1e-8

function linear(beta: number[], features: number[]): number {
  let total = 0
  for (let index = 0; index < beta.length; index += 1) total += beta[index] * features[index]
  return total
}

function thresholds(fit: Pick<OrderedLogitFit, 'theta0' | 'gap'>): { theta0: number; theta1: number } {
  return { theta0: fit.theta0, theta1: fit.theta0 + Math.exp(fit.gap) }
}

/** Ordered probabilities for Black win, draw, White win. */
export function orderedProbabilities(fit: OrderedLogitFit, features: number[]): number[] {
  const eta = linear(fit.beta, features)
  const { theta0, theta1 } = thresholds(fit)
  const belowDraw = sigmoid(theta0 - eta)
  const belowWhite = sigmoid(theta1 - eta)
  const black = belowDraw
  const draw = Math.max(belowWhite - belowDraw, 1e-12)
  const white = Math.max(1 - belowWhite, 1e-12)
  const total = black + draw + white
  return [black / total, draw / total, white / total]
}

function nll(fit: OrderedLogitFit, rows: { x: number[]; y: number }[], l2: number): number {
  let loss = 0
  for (const row of rows) {
    const probabilities = orderedProbabilities(fit, row.x)
    loss += -Math.log(Math.max(probabilities[row.y] ?? 0, 1e-15))
  }
  for (const coefficient of fit.beta) loss += 0.5 * l2 * coefficient * coefficient
  loss += 0.5 * l2 * fit.theta0 * fit.theta0
  return loss
}

function pack(fit: OrderedLogitFit): number[] {
  return [...fit.beta, fit.theta0, fit.gap]
}

function unpack(flat: number[], width: number, previous: OrderedLogitFit): OrderedLogitFit {
  return {
    beta: flat.slice(0, width),
    theta0: flat[width],
    gap: flat[width + 1],
    iterations: previous.iterations,
    converged: previous.converged,
  }
}

/**
 * Cumulative-link ordered logit. Labels are Black win < draw < White win.
 * Threshold order is kept by storing the second cut as theta0 + exp(gap).
 */
export function fitOrderedLogit(
  rows: { x: number[]; y: number }[],
  options?: { l2?: number; maxIterations?: number; tolerance?: number },
): OrderedLogitFit {
  if (rows.length === 0) throw new Error('Ordered logit training has no rows.')
  const width = rows[0].x.length
  const l2 = options?.l2 ?? DEFAULT_L2
  const maxIterations = options?.maxIterations ?? DEFAULT_ITERATIONS
  const tolerance = options?.tolerance ?? DEFAULT_TOLERANCE
  let fit: OrderedLogitFit = {
    beta: new Array<number>(width).fill(0),
    theta0: -0.4,
    gap: 0,
    iterations: 0,
    converged: false,
  }
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    fit.iterations = iteration + 1
    const gradient = new Array<number>(width + 2).fill(0)
    const stepSize = 0.35 / Math.sqrt(iteration + 1)
    const eps = 1e-5
    const base = pack(fit)
    const baseLoss = nll(fit, rows, l2)
    for (let index = 0; index < base.length; index += 1) {
      const trial = [...base]
      trial[index] += eps
      gradient[index] = (nll(unpack(trial, width, fit), rows, l2) - baseLoss) / eps
    }
    for (let index = 0; index < width; index += 1) gradient[index] += l2 * fit.beta[index]
    gradient[width] += l2 * fit.theta0
    let alpha = stepSize
    let accepted = base
    while (alpha >= 1e-6) {
      const trial = base.map((value, index) => value - alpha * gradient[index])
      if (nll(unpack(trial, width, fit), rows, l2) <= baseLoss + 1e-12) {
        accepted = trial
        break
      }
      alpha /= 2
    }
    const moved = Math.max(...accepted.map((value, index) => Math.abs(value - base[index])))
    fit = unpack(accepted, width, fit)
    if (moved < tolerance) {
      fit.converged = true
      break
    }
  }
  return fit
}

export function predictOrderedLogit(fit: OrderedLogitFit, features: number[]): number[] {
  return fromOrderedProbabilities(orderedProbabilities(fit, features))
}

export function orderedTrainingRows(rows: { x: number[]; actual: number }[]): { x: number[]; y: number }[] {
  return rows.map((row) => ({ x: row.x, y: toOrderedLabel(row.actual) }))
}

/**
 * Cricket evaluation is two-way: a win for side A or a win for side B.
 * Draws and ties are stored and not scored, so there is no middle category.
 * With two ordered outcomes the cumulative-link model has one cut.
 * The latent order is a win for side B, then a win for side A, so a larger
 * rating gap for side A raises the chance of the higher category.
 */
export type BinaryOrderedLogitFit = {
  beta: number[]
  theta: number
  iterations: number
  converged: boolean
}

function binaryLinear(beta: number[], features: number[]): number {
  let total = 0
  for (let index = 0; index < beta.length; index += 1) total += beta[index] * (features[index] ?? 0)
  return total
}

/** `[P(side A wins), P(side B wins)]`. Side A is the alphabetically first side. */
export function binaryOrderedProbabilities(fit: BinaryOrderedLogitFit, features: number[]): number[] {
  const eta = binaryLinear(fit.beta, features)
  const sideB = Math.min(1 - 1e-12, Math.max(1e-12, sigmoid(fit.theta - eta)))
  const sideA = 1 - sideB
  return [sideA, sideB]
}

function binaryNll(fit: BinaryOrderedLogitFit, rows: { x: number[]; y: number }[], l2: number): number {
  let loss = 0
  for (const row of rows) {
    const probabilities = binaryOrderedProbabilities(fit, row.x)
    loss += -Math.log(Math.max(probabilities[row.y] ?? 0, 1e-15))
  }
  for (const coefficient of fit.beta) loss += 0.5 * l2 * coefficient * coefficient
  loss += 0.5 * l2 * fit.theta * fit.theta
  return loss
}

function packBinary(fit: BinaryOrderedLogitFit): number[] {
  return [...fit.beta, fit.theta]
}

function unpackBinary(flat: number[], width: number, previous: BinaryOrderedLogitFit): BinaryOrderedLogitFit {
  return {
    beta: flat.slice(0, width),
    theta: flat[width],
    iterations: previous.iterations,
    converged: previous.converged,
  }
}

/**
 * Two-outcome ordered logit. `y` is the cricket study label: 0 when side A
 * wins, 1 when side B wins. The cut `theta` is free, unlike the cricket
 * logistic challenger, which has no intercept.
 */
export function fitBinaryOrderedLogit(
  rows: { x: number[]; y: number }[],
  options?: { l2?: number; maxIterations?: number; tolerance?: number },
): BinaryOrderedLogitFit {
  if (rows.length === 0) throw new Error('Binary ordered logit training has no rows.')
  const width = rows[0].x.length
  const l2 = options?.l2 ?? DEFAULT_L2
  const maxIterations = options?.maxIterations ?? DEFAULT_ITERATIONS
  const tolerance = options?.tolerance ?? DEFAULT_TOLERANCE
  let fit: BinaryOrderedLogitFit = {
    beta: new Array<number>(width).fill(0),
    theta: 0,
    iterations: 0,
    converged: false,
  }
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    fit.iterations = iteration + 1
    const gradient = new Array<number>(width + 1).fill(0)
    const stepSize = 0.35 / Math.sqrt(iteration + 1)
    const eps = 1e-5
    const base = packBinary(fit)
    const baseLoss = binaryNll(fit, rows, l2)
    for (let index = 0; index < base.length; index += 1) {
      const trial = [...base]
      trial[index] += eps
      gradient[index] = (binaryNll(unpackBinary(trial, width, fit), rows, l2) - baseLoss) / eps
    }
    for (let index = 0; index < width; index += 1) gradient[index] += l2 * fit.beta[index]
    gradient[width] += l2 * fit.theta
    let alpha = stepSize
    let accepted = base
    while (alpha >= 1e-6) {
      const trial = base.map((value, index) => value - alpha * gradient[index])
      if (binaryNll(unpackBinary(trial, width, fit), rows, l2) <= baseLoss + 1e-12) {
        accepted = trial
        break
      }
      alpha /= 2
    }
    const moved = Math.max(...accepted.map((value, index) => Math.abs(value - base[index])))
    fit = unpackBinary(accepted, width, fit)
    if (moved < tolerance) {
      fit.converged = true
      break
    }
  }
  return fit
}

export function predictBinaryOrderedLogit(fit: BinaryOrderedLogitFit, features: number[]): number[] {
  return binaryOrderedProbabilities(fit, features)
}
