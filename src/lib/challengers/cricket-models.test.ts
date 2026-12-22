import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { readBacktestDataset } from '../backtests/dataset'

import { fitCricketChallengers, predictCricketChallenger, CRICKET_MODEL_IDS } from './cricket-models'
import { fitForest, predictForest } from './forest'
import { fitGbdt, predictGbdt } from './gbdt'
import {
  captureGlickoCricketState,
  fitGlickoCricket,
  glickoCricketProbabilities,
  glickoMatchesFromCricketRecords,
  parseGlickoCricketState,
  predictFromGlickoCricketState,
  updateGlickoCricketFromState,
  walkGlickoCricket,
  walkGlickoCricketMatches,
} from './glicko-cricket'
import { fitMlp, predictMlp } from './mlp'
import { fitBinaryOrderedLogit, predictBinaryOrderedLogit } from './ordered-logit'
import { assertProbabilityVector } from './probs'
import { scoreStudy, type FeatureRow } from './study'

function cricketRow(partial: Pick<FeatureRow, 'id' | 'date' | 'gap' | 'actual'> & Partial<FeatureRow>): FeatureRow {
  const sideA = partial.sideA ?? 'Australia'
  const sideB = partial.sideB ?? 'England'
  return {
    sport: 'cricket',
    format: 't20',
    sideA,
    sideB,
    home: 0,
    champion: partial.actual === 0 ? [0.6, 0.4] : [0.4, 0.6],
    outcomeIds: [sideA, sideB],
    ...partial,
  }
}

function toyRows(): { x: number[]; y: number }[] {
  const rows: { x: number[]; y: number }[] = []
  for (let index = 0; index < 180; index += 1) {
    const gap = (index % 21) / 10 - 1
    const home = index % 3 === 0 ? 1 : index % 3 === 1 ? -1 : 0
    const y = gap + 0.25 * home > 0 ? 0 : 1
    rows.push({ x: [gap, home], y })
  }
  return rows
}

function cricketHistory(): FeatureRow[] {
  const rows: FeatureRow[] = []
  for (let day = 1; day <= 24; day += 1) {
    const date = `2024-01-${String(day).padStart(2, '0')}`
    const gap = day <= 16 ? 0.4 : -0.3
    rows.push(
      cricketRow({
        id: `m${day}a`,
        date,
        gap,
        home: 1,
        actual: gap > 0 ? 0 : 1,
        sideA: 'Alpha',
        sideB: 'Beta',
      }),
    )
    rows.push(
      cricketRow({
        id: `m${day}b`,
        date,
        gap: -gap,
        home: -1,
        actual: gap > 0 ? 1 : 0,
        sideA: 'Gamma',
        sideB: 'Delta',
      }),
    )
  }
  return rows
}

describe('cricket challenger probabilities', () => {
  const rows = toyRows()

  it('keeps GBDT probabilities normalised and deterministic on two outcomes', () => {
    const first = fitGbdt(rows, 2, { rounds: 8, minLeaf: 8 })
    const second = fitGbdt(rows, 2, { rounds: 8, minLeaf: 8 })
    const left = predictGbdt(first, [0.8, 1])
    const right = predictGbdt(second, [0.8, 1])
    expect(left).toEqual(right)
    assertProbabilityVector(left, 2)
    expect(left[0]).toBeGreaterThan(left[1])
    assertProbabilityVector(predictGbdt(first, [-0.8, -1]), 2)
  })

  it('keeps the two-outcome ordered logit well-defined and ordered by the gap', () => {
    const fit = fitBinaryOrderedLogit(rows)
    const ahead = predictBinaryOrderedLogit(fit, [1, 0])
    const behind = predictBinaryOrderedLogit(fit, [-1, 0])
    assertProbabilityVector(ahead, 2)
    assertProbabilityVector(behind, 2)
    expect(ahead[0]).toBeGreaterThan(ahead[1])
    expect(behind[1]).toBeGreaterThan(behind[0])
    expect(predictBinaryOrderedLogit(fit, [0.2, 0])).toEqual(predictBinaryOrderedLogit(fitBinaryOrderedLogit(rows), [0.2, 0]))
  })

  it('keeps the MLP deterministic from its seed and normalised on two outcomes', () => {
    const first = fitMlp(rows, 2, { epochs: 40, hidden: 6 })
    const second = fitMlp(rows, 2, { epochs: 40, hidden: 6 })
    expect(predictMlp(first, [0.5, 0])).toEqual(predictMlp(second, [0.5, 0]))
    assertProbabilityVector(predictMlp(first, [0.5, 0]), 2)
    expect(predictMlp(first, [0.9, 0])[0]).toBeGreaterThan(predictMlp(first, [-0.9, 0])[0])
  })

  it('keeps the random forest deterministic and calibrated onto two outcomes', () => {
    const first = fitForest(rows, 2, { trees: 8, minLeaf: 6, seed: 11 })
    const second = fitForest(rows, 2, { trees: 8, minLeaf: 6, seed: 11 })
    expect(predictForest(first, [0.4, 1])).toEqual(predictForest(second, [0.4, 1]))
    assertProbabilityVector(predictForest(first, [0.4, 1]), 2)
    expect(first.temperature).toBeGreaterThan(0)
  })
})

describe('Glicko-2 cricket walk', () => {
  it('does not let a same-day result move that morning’s ratings', () => {
    const rows = [
      cricketRow({ id: 'a', date: '2024-05-01', gap: 0, actual: 0, sideA: 'Alpha', sideB: 'Beta', home: 1 }),
      cricketRow({ id: 'b', date: '2024-05-01', gap: 0, actual: 1, sideA: 'Alpha', sideB: 'Gamma', home: 0 }),
      cricketRow({ id: 'c', date: '2024-05-02', gap: 0, actual: 0, sideA: 'Alpha', sideB: 'Beta', home: 0 }),
    ]
    const snapshots = walkGlickoCricket(rows)
    const first = snapshots.find((row) => row.id === 'a')
    const sameDay = snapshots.find((row) => row.id === 'b')
    const next = snapshots.find((row) => row.id === 'c')
    expect(first?.a.rating).toBe(1500)
    expect(sameDay?.a.rating).toBe(1500)
    expect(next?.a.rd).toBeLessThan(first?.a.rd ?? 0)
    expect(next?.b.rating).not.toBe(1500)
    const fit = fitGlickoCricket(snapshots.filter((row) => row.date <= '2024-05-01'))
    assertProbabilityVector(glickoCricketProbabilities(first!, fit), 2)
  })

  it('fits home advantage on training snapshots only', () => {
    const history = cricketHistory()
    const snapshots = walkGlickoCricket(history)
    const train = snapshots.filter((row) => row.date <= '2024-01-16')
    const first = fitGlickoCricket(train)
    const flipped = snapshots.map((row) => (row.date > '2024-01-16' ? { ...row, actual: row.actual === 0 ? 1 : 0 } : row))
    const second = fitGlickoCricket(flipped.filter((row) => row.date <= '2024-01-16'))
    expect(second).toEqual(first)
  })

  it('matches a full replay when it continues from saved state', () => {
    const history = cricketHistory()
    const prefix = history.filter((row) => row.date <= '2024-01-16')
    const full = walkGlickoCricket(history)
    const trainFit = fitGlickoCricket(full.filter((row) => row.date <= '2024-01-16'))
    const saved = parseGlickoCricketState(JSON.parse(JSON.stringify(captureGlickoCricketState(prefix, trainFit.homeElo))))
    const continued = updateGlickoCricketFromState(saved, history)
    const replayed = captureGlickoCricketState(history, trainFit.homeElo)
    expect(continued.state.teams).toEqual(replayed.teams)
    expect(continued.state.matchCount).toBe(replayed.matchCount)
    expect(continued.state.asOfDate).toBe(replayed.asOfDate)
    expect(continued.state.homeElo).toBe(replayed.homeElo)
    const later = full.filter((row) => row.date > '2024-01-16')
    expect(continued.snapshots).toEqual(later)
    let cursor = saved
    const laterDates = [...new Set(history.filter((row) => row.date > saved.asOfDate).map((row) => row.date))].sort()
    for (const date of laterDates) {
      const day = history.filter((row) => row.date === date)
      for (const row of day) {
        const snapshot = full.find((candidate) => candidate.id === row.id)
        expect(snapshot).toBeDefined()
        expect(
          predictFromGlickoCricketState(cursor, {
            sideA: row.sideA,
            sideB: row.sideB,
            date: row.date,
            home: row.home,
          }),
        ).toEqual(glickoCricketProbabilities(snapshot!, trainFit))
      }
      cursor = updateGlickoCricketFromState(cursor, day).state
    }
    const sameDay = history.filter((row) => row.date === '2024-01-17')
    const morning = updateGlickoCricketFromState(saved, sameDay)
    expect(morning.snapshots).toEqual(later.filter((row) => row.date === '2024-01-17'))
    expect(morning.snapshots[0]?.a.rating).toBe(later.find((row) => row.id === 'm17a')?.a.rating)
    expect(morning.snapshots[1]?.a.rating).toBe(later.find((row) => row.id === 'm17b')?.a.rating)
  })

  it('rebuilds the committed cricket Glicko-2 state from the merged match files', async () => {
    const long = await readBacktestDataset(path.join(process.cwd(), 'data/backtests/cricket-long.json'))
    const short = await readBacktestDataset(path.join(process.cwd(), 'data/backtests/cricket.json'))
    const byId = new Map([...long.records, ...short.records].map((record) => [record.id, record]))
    const matches = glickoMatchesFromCricketRecords([...byId.values()])
    const saved = parseGlickoCricketState(JSON.parse(readFileSync('data/live/glicko-cricket.json', 'utf8')))
    const trainFit = fitGlickoCricket(walkGlickoCricketMatches(matches.filter((match) => match.date <= '2025-12-31')))
    const rebuilt = captureGlickoCricketState(matches, trainFit.homeElo)
    expect(saved).toEqual(rebuilt)
    const prefix = matches.filter((match) => match.date <= '2025-12-31')
    const fromPrefix = updateGlickoCricketFromState(captureGlickoCricketState(prefix, trainFit.homeElo), matches)
    expect(fromPrefix.state.teams).toEqual(rebuilt.teams)
    expect(fromPrefix.state.matchCount).toBe(rebuilt.matchCount)
    expect(fromPrefix.state.asOfDate).toBe(rebuilt.asOfDate)
    expect(saved.asOfDate).toBe(rebuilt.asOfDate)
    expect(saved.matchCount).toBe(rebuilt.matchCount)
  })
})

describe('cricket study leakage', () => {
  it('does not let held-out labels change the extra cricket challengers', () => {
    const rows = cricketHistory()
    const first = scoreStudy({
      sport: 'cricket',
      championId: 'cricket-0.2.0-draft',
      championVersion: '0.2.0-draft',
      rows,
      trainThrough: '2024-01-16',
      testFrom: '2024-01-17',
      features: 'gap and home',
    })
    const flipped = rows.map((row) => (row.date >= '2024-01-17' ? { ...row, actual: row.actual === 0 ? 1 : 0 } : row))
    const second = scoreStudy({
      sport: 'cricket',
      championId: 'cricket-0.2.0-draft',
      championVersion: '0.2.0-draft',
      rows: flipped,
      trainThrough: '2024-01-16',
      testFrom: '2024-01-17',
      features: 'gap and home',
    })
    expect(first.study.models.map((model) => model.id)).toEqual([
      'cricket-0.2.0-draft',
      'logistic-rating-gap',
      ...CRICKET_MODEL_IDS,
      'coin-flip',
    ])
    expect(first.study.outcomes).toContain('Draws are not scored')
    for (const id of ['gbdt-softmax', 'ordered-logit', 'mlp-hidden', 'random-forest'] as const) {
      expect(first.scored.map((row) => row.extras[id])).toEqual(second.scored.map((row) => row.extras[id]))
    }
    const train = rows.filter((row) => row.date <= '2024-01-16')
    const fits = fitCricketChallengers(train, rows)
    const laterFits = fitCricketChallengers(train, flipped)
    const heldOut = rows.find((row) => row.id === 'm17a')
    expect(heldOut).toBeDefined()
    expect(predictCricketChallenger(fits, 'glicko-2', heldOut!)).toEqual(predictCricketChallenger(laterFits, 'glicko-2', heldOut!))
    for (const row of first.scored) {
      assertProbabilityVector(row.logistic, 2)
      for (const id of CRICKET_MODEL_IDS) assertProbabilityVector(row.extras[id] ?? [], 2)
    }
  })
})
