import { describe, expect, it } from 'vitest'

import { fitChessChallengers, predictChessChallenger, CHESS_MODEL_IDS } from './chess-models'
import { fitForest, predictForest } from './forest'
import { fitGbdt, predictGbdt } from './gbdt'
import { fitGlickoChess, glickoChessProbabilities, walkGlickoChess } from './glicko-chess'
import { fitMlp, predictMlp } from './mlp'
import { fitOrderedLogit, orderedTrainingRows, predictOrderedLogit } from './ordered-logit'
import { assertProbabilityVector } from './probs'
import { scoreStudy, type FeatureRow } from './study'

function chessRow(partial: Pick<FeatureRow, 'id' | 'date' | 'gap' | 'actual'> & Partial<FeatureRow>): FeatureRow {
  const sideA = partial.sideA ?? 'White'
  const sideB = partial.sideB ?? 'Black'
  return {
    sport: 'chess',
    format: 'classical',
    sideA,
    sideB,
    home: 0,
    champion: partial.actual === 0 ? [0.5, 0.3, 0.2] : partial.actual === 1 ? [0.3, 0.4, 0.3] : [0.2, 0.3, 0.5],
    outcomeIds: [sideA, 'draw', sideB],
    ...partial,
  }
}

function toyRows(): { x: number[]; y: number }[] {
  const rows: { x: number[]; y: number }[] = []
  for (let index = 0; index < 180; index += 1) {
    const gap = (index % 21) / 10 - 1
    const y = gap > 0.35 ? 0 : gap < -0.35 ? 2 : 1
    rows.push({ x: [gap], y })
  }
  return rows
}

function chessHistory(): FeatureRow[] {
  const rows: FeatureRow[] = []
  for (let day = 1; day <= 24; day += 1) {
    const date = `2024-01-${String(day).padStart(2, '0')}`
    const gap = day <= 16 ? 0.4 : -0.3
    rows.push(
      chessRow({
        id: `g${day}a`,
        date,
        gap,
        actual: day % 5 === 0 ? 1 : gap > 0 ? 0 : 2,
        sideA: 'Alpha',
        sideB: 'Beta',
      }),
    )
    rows.push(
      chessRow({
        id: `g${day}b`,
        date,
        gap: -gap,
        actual: day % 4 === 0 ? 1 : gap > 0 ? 2 : 0,
        sideA: 'Gamma',
        sideB: 'Delta',
      }),
    )
  }
  return rows
}

describe('chess challenger probabilities', () => {
  const rows = toyRows()

  it('keeps GBDT probabilities normalised and deterministic', () => {
    const first = fitGbdt(rows, 3, { rounds: 8, minLeaf: 8 })
    const second = fitGbdt(rows, 3, { rounds: 8, minLeaf: 8 })
    const left = predictGbdt(first, [0.8])
    const right = predictGbdt(second, [0.8])
    expect(left).toEqual(right)
    assertProbabilityVector(left)
    expect(left[0]).toBeGreaterThan(left[2])
    assertProbabilityVector(predictGbdt(first, [-0.8]))
  })

  it('keeps ordered-logit probabilities normalised and ordered by the gap', () => {
    const fit = fitOrderedLogit(orderedTrainingRows(rows.map((row) => ({ x: row.x, actual: row.y }))))
    const ahead = predictOrderedLogit(fit, [1])
    const behind = predictOrderedLogit(fit, [-1])
    assertProbabilityVector(ahead)
    assertProbabilityVector(behind)
    expect(ahead[0]).toBeGreaterThan(ahead[2])
    expect(behind[2]).toBeGreaterThan(behind[0])
    expect(predictOrderedLogit(fit, [0.2])).toEqual(predictOrderedLogit(fitOrderedLogit(orderedTrainingRows(rows.map((row) => ({ x: row.x, actual: row.y })))), [0.2]))
  })

  it('keeps the MLP deterministic from its seed and normalised', () => {
    const first = fitMlp(rows, 3, { epochs: 40, hidden: 6 })
    const second = fitMlp(rows, 3, { epochs: 40, hidden: 6 })
    expect(predictMlp(first, [0.5])).toEqual(predictMlp(second, [0.5]))
    assertProbabilityVector(predictMlp(first, [0.5]))
    expect(predictMlp(first, [0.9])[0]).toBeGreaterThan(predictMlp(first, [-0.9])[0])
  })

  it('keeps the random forest deterministic and calibrated onto three outcomes', () => {
    const first = fitForest(rows, 3, { trees: 8, minLeaf: 6, seed: 11 })
    const second = fitForest(rows, 3, { trees: 8, minLeaf: 6, seed: 11 })
    expect(predictForest(first, [0.4])).toEqual(predictForest(second, [0.4]))
    assertProbabilityVector(predictForest(first, [0.4]))
    expect(first.temperature).toBeGreaterThan(0)
  })
})

describe('Glicko-2 chess walk', () => {
  it('does not let a same-day result move that morning’s ratings', () => {
    const rows = [
      chessRow({ id: 'a', date: '2024-05-01', gap: 0, actual: 0, sideA: 'Alpha', sideB: 'Beta' }),
      chessRow({ id: 'b', date: '2024-05-01', gap: 0, actual: 2, sideA: 'Alpha', sideB: 'Gamma' }),
      chessRow({ id: 'c', date: '2024-05-02', gap: 0, actual: 1, sideA: 'Alpha', sideB: 'Beta' }),
    ]
    const snapshots = walkGlickoChess(rows)
    const first = snapshots.find((row) => row.id === 'a')
    const sameDay = snapshots.find((row) => row.id === 'b')
    const next = snapshots.find((row) => row.id === 'c')
    expect(first?.white.rating).toBe(1500)
    expect(sameDay?.white.rating).toBe(1500)
    expect(next?.white.rd).toBeLessThan(first?.white.rd ?? 0)
    expect(next?.black.rating).not.toBe(1500)
    const fit = fitGlickoChess(snapshots.filter((row) => row.date <= '2024-05-01'))
    assertProbabilityVector(glickoChessProbabilities(first!, fit))
  })

  it('fits White advantage and the draw curve on training snapshots only', () => {
    const history = chessHistory()
    const snapshots = walkGlickoChess(history)
    const train = snapshots.filter((row) => row.date <= '2024-01-16')
    const first = fitGlickoChess(train)
    const flipped = snapshots.map((row) => (row.date > '2024-01-16' ? { ...row, actual: row.actual === 0 ? 2 : 0 } : row))
    const second = fitGlickoChess(flipped.filter((row) => row.date <= '2024-01-16'))
    expect(second).toEqual(first)
  })
})

describe('chess study leakage', () => {
  it('does not let held-out labels change the extra chess challengers', () => {
    const rows = chessHistory()
    const first = scoreStudy({
      sport: 'chess',
      championId: 'chess-0.3.0-draft',
      championVersion: '0.3.0-draft',
      rows,
      trainThrough: '2024-01-16',
      testFrom: '2024-01-17',
      features: 'gap',
    })
    const flipped = rows.map((row) => (row.date >= '2024-01-17' ? { ...row, actual: row.actual === 0 ? 2 : row.actual === 2 ? 0 : 1 } : row))
    const second = scoreStudy({
      sport: 'chess',
      championId: 'chess-0.3.0-draft',
      championVersion: '0.3.0-draft',
      rows: flipped,
      trainThrough: '2024-01-16',
      testFrom: '2024-01-17',
      features: 'gap',
    })
    expect(first.study.models.map((model) => model.id)).toEqual([
      'chess-0.3.0-draft',
      'logistic-multinomial',
      ...CHESS_MODEL_IDS,
      'coin-flip',
      'draw-rate',
    ])
    for (const id of ['gbdt-softmax', 'ordered-logit', 'mlp-hidden', 'random-forest'] as const) {
      expect(first.scored.map((row) => row.extras[id])).toEqual(second.scored.map((row) => row.extras[id]))
    }
    const train = rows.filter((row) => row.date <= '2024-01-16')
    const fits = fitChessChallengers(train, rows)
    const laterFits = fitChessChallengers(
      train,
      flipped,
    )
    const heldOut = rows.find((row) => row.id === 'g17a')
    expect(heldOut).toBeDefined()
    // Rating updates after 16 January may change later Glicko forecasts, but the
    // first held-out morning still uses only earlier dates.
    expect(predictChessChallenger(fits, 'glicko-2', heldOut!)).toEqual(predictChessChallenger(laterFits, 'glicko-2', heldOut!))
    for (const row of first.scored) {
      assertProbabilityVector(row.logistic)
      for (const id of CHESS_MODEL_IDS) assertProbabilityVector(row.extras[id] ?? [])
    }
  })
})
