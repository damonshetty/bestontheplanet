/**
 * Small logistic regression, fit in process.
 * No network call and no extra package. Ridge is a small diagonal term so a
 * separated sample cannot send a coefficient to infinity.
 * Cricket uses a symmetric model with no intercept. Chess uses a multinomial
 * model whose intercepts are White's first-move edge.
 */

const DEFAULT_L2 = 1e-4
const DEFAULT_ITERATIONS = 40
const DEFAULT_TOLERANCE = 1e-8

export type LogisticFit = {
  coefficients: number[]
  iterations: number
  converged: boolean
}

export type MultinomialFit = {
  /** One coefficient row per non-reference class, in class order. The reference class is all zeros. */
  coefficients: number[][]
  classes: number
  iterations: number
  converged: boolean
}

export function sigmoid(value: number): number {
  if (value >= 0) {
    const exp = Math.exp(-value)
    return 1 / (1 + exp)
  }
  const exp = Math.exp(value)
  return exp / (1 + exp)
}

function dot(left: number[], right: number[]): number {
  let total = 0
  for (let index = 0; index < left.length; index += 1) total += left[index] * right[index]
  return total
}

function checkRows(rows: { x: number[] }[], label: string): number {
  if (rows.length === 0) throw new Error(`${label} needs at least one row.`)
  const width = rows[0].x.length
  if (width === 0) throw new Error(`${label} needs at least one feature.`)
  for (const row of rows) {
    if (row.x.length !== width) throw new Error(`${label} rows must share a feature count.`)
    if (row.x.some((value) => !Number.isFinite(value))) throw new Error(`${label} features must be finite.`)
  }
  return width
}

/** Solve `matrix * x = right` by Gaussian elimination. `matrix` is copied. */
function solve(matrix: number[][], right: number[]): number[] {
  const size = right.length
  const rows = matrix.map((row, index) => [...row, right[index]])
  for (let column = 0; column < size; column += 1) {
    let pivot = column
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row
    }
    if (Math.abs(rows[pivot][column]) < 1e-12) throw new Error('Logistic Hessian is singular.')
    const swap = rows[column]
    rows[column] = rows[pivot]
    rows[pivot] = swap
    const scale = rows[column][column]
    for (let entry = column; entry <= size; entry += 1) rows[column][entry] /= scale
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue
      const factor = rows[row][column]
      if (factor === 0) continue
      for (let entry = column; entry <= size; entry += 1) rows[row][entry] -= factor * rows[column][entry]
    }
  }
  return rows.map((row) => row[size])
}

function binaryNll(coefficients: number[], rows: { x: number[]; y: 0 | 1 }[], l2: number): number {
  let loss = 0
  for (const row of rows) {
    const probability = Math.min(1 - 1e-15, Math.max(1e-15, sigmoid(dot(coefficients, row.x))))
    loss += row.y === 1 ? -Math.log(probability) : -Math.log(1 - probability)
  }
  for (const coefficient of coefficients) loss += 0.5 * l2 * coefficient * coefficient
  return loss
}

/**
 * Binary logistic regression. `x` must already be in the orientation that
 * makes the label 1. There is no added intercept column.
 */
export function fitBinaryLogistic(
  rows: { x: number[]; y: 0 | 1 }[],
  options?: { l2?: number; maxIterations?: number; tolerance?: number },
): LogisticFit {
  const width = checkRows(rows, 'Binary logistic regression')
  for (const row of rows) {
    if (row.y !== 0 && row.y !== 1) throw new Error('Binary logistic regression labels must be 0 or 1.')
  }
  const l2 = options?.l2 ?? DEFAULT_L2
  const maxIterations = options?.maxIterations ?? DEFAULT_ITERATIONS
  const tolerance = options?.tolerance ?? DEFAULT_TOLERANCE
  let coefficients = new Array<number>(width).fill(0)
  let iterations = 0
  let converged = false
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    iterations = iteration + 1
    const gradient = new Array<number>(width).fill(0)
    const hessian = Array.from({ length: width }, () => new Array<number>(width).fill(0))
    for (const row of rows) {
      const probability = sigmoid(dot(coefficients, row.x))
      const weight = Math.max(probability * (1 - probability), 1e-12)
      const error = probability - row.y
      for (let left = 0; left < width; left += 1) {
        gradient[left] += error * row.x[left]
        for (let right = 0; right < width; right += 1) hessian[left][right] += weight * row.x[left] * row.x[right]
      }
    }
    for (let index = 0; index < width; index += 1) {
      gradient[index] += l2 * coefficients[index]
      hessian[index][index] += l2
    }
    const step = solve(hessian, gradient)
    const loss = binaryNll(coefficients, rows, l2)
    let alpha = 1
    let accepted = coefficients
    while (alpha >= 1e-4) {
      const trial = coefficients.map((value, index) => value - alpha * step[index])
      if (binaryNll(trial, rows, l2) <= loss + 1e-9) {
        accepted = trial
        break
      }
      alpha /= 2
    }
    const moved = Math.max(...accepted.map((value, index) => Math.abs(value - coefficients[index])))
    coefficients = accepted
    if (moved < tolerance) {
      converged = true
      break
    }
  }
  return { coefficients, iterations, converged }
}

export function predictBinary(coefficients: number[], features: number[]): number {
  if (coefficients.length !== features.length) throw new Error('Binary logistic features do not match the fit.')
  return sigmoid(dot(coefficients, features))
}

function softmax(scores: number[]): number[] {
  const peak = Math.max(...scores)
  const shifted = scores.map((score) => Math.exp(score - peak))
  const total = shifted.reduce((sum, value) => sum + value, 0)
  return shifted.map((value) => value / total)
}

function classScores(coefficients: number[][], features: number[]): number[] {
  const classes = coefficients.length + 1
  const scores = new Array<number>(classes).fill(0)
  for (let label = 0; label < coefficients.length; label += 1) scores[label] = dot(coefficients[label], features)
  return scores
}

function multinomialNll(coefficients: number[][], rows: { x: number[]; y: number }[], l2: number): number {
  let loss = 0
  for (const row of rows) {
    const probabilities = softmax(classScores(coefficients, row.x))
    loss += -Math.log(Math.max(probabilities[row.y] ?? 0, 1e-15))
  }
  for (const row of coefficients) {
    for (const coefficient of row) loss += 0.5 * l2 * coefficient * coefficient
  }
  return loss
}

/**
 * Multinomial logistic regression. Class `classes - 1` is the reference and
 * its coefficients stay zero. `y` is the class index.
 */
export function fitMultinomialLogistic(
  rows: { x: number[]; y: number }[],
  classes: number,
  options?: { l2?: number; maxIterations?: number; tolerance?: number },
): MultinomialFit {
  const width = checkRows(rows, 'Multinomial logistic regression')
  if (!Number.isInteger(classes) || classes < 2) throw new Error('Multinomial logistic regression needs at least two classes.')
  for (const row of rows) {
    if (!Number.isInteger(row.y) || row.y < 0 || row.y >= classes) {
      throw new Error('Multinomial class index is outside the class list.')
    }
  }
  const l2 = options?.l2 ?? DEFAULT_L2
  const maxIterations = options?.maxIterations ?? DEFAULT_ITERATIONS
  const tolerance = options?.tolerance ?? DEFAULT_TOLERANCE
  const free = classes - 1
  const pack = (coefficients: number[][]) => coefficients.flat()
  const unpack = (flat: number[]): number[][] => {
    const out: number[][] = []
    for (let label = 0; label < free; label += 1) out.push(flat.slice(label * width, (label + 1) * width))
    return out
  }
  let coefficients = Array.from({ length: free }, () => new Array<number>(width).fill(0))
  let iterations = 0
  let converged = false
  const size = free * width
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    iterations = iteration + 1
    const gradient = new Array<number>(size).fill(0)
    const hessian = Array.from({ length: size }, () => new Array<number>(size).fill(0))
    for (const row of rows) {
      const probabilities = softmax(classScores(coefficients, row.x))
      for (let leftClass = 0; leftClass < free; leftClass += 1) {
        const error = probabilities[leftClass] - (row.y === leftClass ? 1 : 0)
        for (let left = 0; left < width; left += 1) gradient[leftClass * width + left] += error * row.x[left]
        for (let rightClass = 0; rightClass < free; rightClass += 1) {
          const weight = probabilities[leftClass] * ((leftClass === rightClass ? 1 : 0) - probabilities[rightClass])
          for (let left = 0; left < width; left += 1) {
            for (let right = 0; right < width; right += 1) {
              hessian[leftClass * width + left][rightClass * width + right] += weight * row.x[left] * row.x[right]
            }
          }
        }
      }
    }
    for (let index = 0; index < size; index += 1) {
      gradient[index] += l2 * pack(coefficients)[index]
      hessian[index][index] += l2
    }
    const step = solve(hessian, gradient)
    const flat = pack(coefficients)
    const loss = multinomialNll(coefficients, rows, l2)
    let alpha = 1
    let accepted = flat
    while (alpha >= 1e-4) {
      const trial = flat.map((value, index) => value - alpha * step[index])
      if (multinomialNll(unpack(trial), rows, l2) <= loss + 1e-9) {
        accepted = trial
        break
      }
      alpha /= 2
    }
    const moved = Math.max(...accepted.map((value, index) => Math.abs(value - flat[index])))
    coefficients = unpack(accepted)
    if (moved < tolerance) {
      converged = true
      break
    }
  }
  return { coefficients, classes, iterations, converged }
}

export function predictMultinomial(fit: MultinomialFit, features: number[]): number[] {
  if (fit.coefficients[0]?.length !== features.length) throw new Error('Multinomial features do not match the fit.')
  return softmax(classScores(fit.coefficients, features))
}
