import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import type { BacktestRecord } from '../backtests/types'
import { readBacktestDataset, toStudyResults } from '../backtests/dataset'
import { scoreCategory } from '../scoring/engine'
import { methods } from '../../seed/methods'
import {
  captureEloCricketState,
  parseEloCricketState,
  predictEloCricketFromState,
  updateEloCricketFromState,
} from './elo-cricket'
import { fitForest, predictForest } from './forest'
import { fitGbdt, predictGbdt } from './gbdt'
import { fitMlp, predictMlp } from './mlp'
import { fitBinaryOrderedLogit, predictBinaryOrderedLogit } from './ordered-logit'
import { loadCricketModelState, parseCricketBatchModelState, predictAllCricketModelsFromState } from './cricket-state'
import { trainBinary } from './study'
import { walkCricket } from './walk'
import { assertProbabilityVector } from './probs'
import { predictBinary } from './logistic'

function record(
  id: string,
  date: string,
  winner: string,
  loser: string,
  homeId: string | null = winner,
): BacktestRecord {
  return {
    id,
    matchId: id,
    eventDate: date,
    eventName: 'Match',
    eventTier: 4,
    personId: winner,
    opponentId: loser,
    outcome: 'win',
    scoreable: true,
    resultLabel: 'winner',
    cricketFormat: 't20',
    homeId,
    sourceUrl: 'https://cricsheet.org/downloads/',
    checkedOn: '2026-12-01',
    credit: 'Cricsheet',
    secondSourceUrl: null,
  }
}

function history(): BacktestRecord[] {
  const rows: BacktestRecord[] = []
  for (let day = 1; day <= 20; day += 1) {
    const date = `2024-0${day <= 9 ? 1 : 2}-${String(day <= 9 ? day : day - 9).padStart(2, '0')}`
    rows.push(record(`m${day}a`, date, day % 2 === 0 ? 'Alpha' : 'Beta', day % 2 === 0 ? 'Beta' : 'Alpha', 'Alpha'))
    rows.push(record(`m${day}b`, date, 'Gamma', 'Delta', null))
  }
  rows.push(record('old', '2022-01-01', 'Alpha', 'Gamma', 'Alpha'))
  return rows
}

describe('cricket Elo champion state', () => {
  it('matches a full replay after incremental updates from saved state', () => {
    const records = history()
    const cutoff = '2024-01-09'
    const prefix = records.filter((row) => row.eventDate <= cutoff)
    const saved = parseEloCricketState(
      JSON.parse(
        JSON.stringify(
          captureEloCricketState({
            records: prefix,
            config: methods.cricket,
            championId: 'cricket-0.2.0-draft',
            championVersion: '0.2.0-draft',
          }),
        ),
      ),
    )
    const updated = updateEloCricketFromState(saved, records)
    const replayed = captureEloCricketState({
      records,
      config: methods.cricket,
      championId: 'cricket-0.2.0-draft',
      championVersion: '0.2.0-draft',
    })
    expect(updated.asOfDate).toBe(replayed.asOfDate)
    expect(updated.matchCount).toBe(replayed.matchCount)
    expect(updated.teams).toEqual(replayed.teams)
    expect(updated.results).toEqual(replayed.results)

    const walked = walkCricket({ config: methods.cricket, records })
    const beforeLater = updateEloCricketFromState(saved, records.filter((row) => row.eventDate < '2024-02-01'))
    const sameDay = walked.filter((row) => row.date === '2024-02-01')
    expect(sameDay).toHaveLength(2)
    for (const row of sameDay) {
      expect(predictEloCricketFromState(beforeLater, { sideA: row.sideA, sideB: row.sideB, date: row.date })).toEqual(row.champion)
    }
    expect(sameDay[0]?.champion).toEqual(
      predictEloCricketFromState(beforeLater, { sideA: sameDay[0].sideA, sideB: sameDay[0].sideB, date: sameDay[0].date }),
    )
  })

  it('rebuilds the committed Elo state from the saved window', () => {
    const saved = parseEloCricketState(JSON.parse(readFileSync('data/live/elo-cricket.json', 'utf8')))
    expect(saved.championId).toBe('cricket-0.2.0-draft')
    expect(saved.window.windowMonths).toBe(12)
    expect(saved.results.length).toBeGreaterThan(0)
    expect(saved.results.every((row) => row.eventDate <= saved.asOfDate)).toBe(true)
    const engine = toStudyResults(
      saved.results.map((row) => ({
        id: row.id,
        matchId: row.eventId,
        eventDate: row.eventDate,
        eventName: 'Match',
        eventTier: row.eventTier,
        personId: row.personId,
        opponentId: row.opponentId,
        outcome: row.outcome,
        scoreable: true,
        resultLabel: 'winner',
        cricketFormat: row.cricketFormat ?? undefined,
        homeId: null,
        sourceUrl: row.sourceUrl,
        checkedOn: '2026-12-01',
        credit: 'Cricsheet',
        secondSourceUrl: null,
      })),
    )
    const people = [...new Set(saved.results.flatMap((row) => [row.personId, row.opponentId]))]
      .sort()
      .map((id) => ({ id, status: 'active' as const }))
    const prepared = scoreCategory({ config: saved.config, people, results: engine, asOf: saved.asOfDate }, { rankBands: false })
    const australia = [...prepared.ranked, ...prepared.provisional, ...prepared.inactive].find((row) => row.personId === 'Australia')
    expect(australia?.elo).toBe(saved.teams.Australia?.elo)
    expect(australia?.ratingDeviation).toBe(saved.teams.Australia?.rd)
  })

  it('matches a full champion replay from 2002', async () => {
    const long = await readBacktestDataset(path.join(process.cwd(), 'data/backtests/cricket-long.json'))
    const short = await readBacktestDataset(path.join(process.cwd(), 'data/backtests/cricket.json'))
    const byId = new Map([...long.records, ...short.records].map((record) => [record.id, record]))
    const saved = parseEloCricketState(JSON.parse(readFileSync('data/live/elo-cricket.json', 'utf8')))
    const replayed = captureEloCricketState({
      records: [...byId.values()],
      config: saved.config,
      championId: saved.championId,
      championVersion: saved.championVersion,
    })
    expect(replayed.asOfDate).toBe(saved.asOfDate)
    expect(replayed.matchCount).toBe(saved.matchCount)
    expect(replayed.teams).toEqual(saved.teams)
    const prefix = [...byId.values()].filter((record) => record.eventDate <= '2025-12-31')
    const updated = updateEloCricketFromState(
      captureEloCricketState({
        records: prefix,
        config: saved.config,
        championId: saved.championId,
        championVersion: saved.championVersion,
      }),
      [...byId.values()],
    )
    expect(updated.teams).toEqual(replayed.teams)
    expect(updated.matchCount).toBe(replayed.matchCount)
  })
})

describe('cricket batch-fit challenger state', () => {
  it('loads serialized batch-fit models to the same probabilities as a fresh fit', () => {
    const rows = []
    for (let index = 0; index < 180; index += 1) {
      const gap = (index % 21) / 10 - 1
      const home = index % 3 === 0 ? 1 : index % 3 === 1 ? -1 : 0
      rows.push({
        id: `r${index}`,
        date: '2024-01-01',
        sport: 'cricket' as const,
        format: 't20' as const,
        sideA: 'A',
        sideB: 'B',
        gap,
        home,
        actual: gap + 0.25 * home > 0 ? 0 : 1,
        champion: [0.5, 0.5],
        outcomeIds: ['A', 'B'],
      })
    }
    const logistic = trainBinary(rows)
    const labelled = rows.map((row) => ({ x: [row.gap, row.home], y: row.actual }))
    const fresh = {
      logistic,
      ordered: fitBinaryOrderedLogit(labelled),
      gbdt: fitGbdt(labelled, 2, { rounds: 8, minLeaf: 8 }),
      forest: fitForest(labelled, 2, { trees: 8, minLeaf: 6, seed: 11 }),
      mlp: fitMlp(labelled, 2, { epochs: 40, hidden: 6 }),
    }
    const loaded = parseCricketBatchModelState(
      JSON.parse(
        JSON.stringify({
          schema: 'cricket-challenger-state/1',
          trainedThrough: '2024-01-01',
          trainN: rows.length,
          features: ['gap', 'home'],
          featureNote: 'batch-fit',
          logistic: { homeUsed: fresh.logistic.homeUsed, fit: fresh.logistic.fit },
          orderedLogit: fresh.ordered,
          gbdt: fresh.gbdt,
          forest: fresh.forest,
          mlp: fresh.mlp,
        }),
      ),
    )
    const features = [0.4, 1]
    const logisticSideA = predictBinary(loaded.logistic.fit.coefficients, loaded.logistic.homeUsed ? features : [features[0]])
    const freshSideA = predictBinary(fresh.logistic.fit.coefficients, fresh.logistic.homeUsed ? features : [features[0]])
    expect(logisticSideA).toBe(freshSideA)
    expect(predictBinaryOrderedLogit(loaded.orderedLogit, features)).toEqual(predictBinaryOrderedLogit(fresh.ordered, features))
    expect(predictGbdt(loaded.gbdt, features)).toEqual(predictGbdt(fresh.gbdt, features))
    expect(predictForest(loaded.forest, features)).toEqual(predictForest(fresh.forest, features))
    expect(predictMlp(loaded.mlp, features)).toEqual(predictMlp(fresh.mlp, features))
  })

  it('scores an upcoming fixture from the committed state files', () => {
    const state = loadCricketModelState()
    expect(state.challengers.trainN).toBe(6127)
    expect(state.challengers.trainedThrough).toBe('2025-12-31')
    expect(state.challengers.featureNote).toContain('does not refit')
    const scored = predictAllCricketModelsFromState(
      { sideA: 'India', sideB: 'Australia', date: '2026-12-26', homeId: 'India' },
      state,
    )
    expect(scored.sideA).toBe('Australia')
    expect(scored.sideB).toBe('India')
    expect(Object.keys(scored.models).sort()).toEqual(
      ['cricket-0.2.0-draft', 'gbdt-softmax', 'glicko-2', 'logistic-rating-gap', 'mlp-hidden', 'ordered-logit', 'random-forest'].sort(),
    )
    for (const probabilities of Object.values(scored.models)) assertProbabilityVector(probabilities, 2)
  })
})
