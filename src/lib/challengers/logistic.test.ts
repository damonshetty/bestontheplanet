import { describe, expect, it } from 'vitest'

import { fitBinaryLogistic, fitMultinomialLogistic, predictBinary, predictMultinomial, sigmoid } from './logistic'

function random(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

describe('logistic regression', () => {
  it('recovers a gap and a home coefficient from a known sigmoid', () => {
    const next = random(7)
    const rows: { x: number[]; y: 0 | 1 }[] = []
    for (let index = 0; index < 4000; index += 1) {
      const gap = next() * 4 - 2
      const home = next() < 0.33 ? -1 : next() < 0.5 ? 0 : 1
      const probability = sigmoid(1.1 * gap + 0.45 * home)
      rows.push({ x: [gap, home], y: next() < probability ? 1 : 0 })
    }
    const fit = fitBinaryLogistic(rows)
    expect(fit.converged).toBe(true)
    expect(fit.coefficients[0]).toBeGreaterThan(0.9)
    expect(fit.coefficients[0]).toBeLessThan(1.3)
    expect(fit.coefficients[1]).toBeGreaterThan(0.25)
    expect(fit.coefficients[1]).toBeLessThan(0.7)
    const even = predictBinary(fit.coefficients, [0, 0])
    expect(even).toBeGreaterThan(0.45)
    expect(even).toBeLessThan(0.55)
  })

  it('gives a higher probability when the rating gap and the home flag favour that side', () => {
    const fit = fitBinaryLogistic([
      { x: [1, 1], y: 1 },
      { x: [1, 1], y: 1 },
      { x: [1, 0], y: 1 },
      { x: [-1, -1], y: 0 },
      { x: [-1, -1], y: 0 },
      { x: [-1, 0], y: 0 },
      { x: [0.2, 1], y: 1 },
      { x: [-0.2, -1], y: 0 },
    ])
    expect(predictBinary(fit.coefficients, [0.8, 1])).toBeGreaterThan(predictBinary(fit.coefficients, [0.8, -1]))
    expect(predictBinary(fit.coefficients, [1, 0])).toBeGreaterThan(predictBinary(fit.coefficients, [-1, 0]))
  })

  it('keeps multinomial probabilities on three outcomes and follows the rating gap', () => {
    const next = random(11)
    const rows: { x: number[]; y: number }[] = []
    for (let index = 0; index < 3000; index += 1) {
      const gap = next() * 3 - 1.5
      const scores = [0.4 + 1.4 * gap, -0.2 - 0.1 * gap, 0]
      const peak = Math.max(...scores)
      const weights = scores.map((score) => Math.exp(score - peak))
      const total = weights.reduce((sum, weight) => sum + weight, 0)
      const draw = next()
      let cursor = 0
      let label = 2
      for (let candidate = 0; candidate < 3; candidate += 1) {
        cursor += weights[candidate] / total
        if (draw <= cursor) {
          label = candidate
          break
        }
      }
      rows.push({ x: [1, gap], y: label })
    }
    const fit = fitMultinomialLogistic(rows, 3)
    expect(fit.converged).toBe(true)
    const ahead = predictMultinomial(fit, [1, 1.2])
    const behind = predictMultinomial(fit, [1, -1.2])
    expect(ahead.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 8)
    expect(ahead).toHaveLength(3)
    expect(ahead[0]).toBeGreaterThan(ahead[2])
    expect(behind[2]).toBeGreaterThan(behind[0])
    expect(ahead.every((value) => value > 0 && value < 1)).toBe(true)
  })
})
