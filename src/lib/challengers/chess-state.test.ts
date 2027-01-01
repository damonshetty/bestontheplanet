import { mkdtemp, mkdir, readFile, rm, cp } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import type { BacktestRecord } from '../backtests/types'
import { readBacktestDataset } from '../backtests/dataset'
import { method030 } from '../predictions/method030'
import { methods } from '../../seed/methods'
import {
  captureEloChessState,
  eloChessGapFromState,
  parseEloChessState,
  predictEloChessFromState,
  recordsFromEloChessState,
  updateEloChessFromState,
} from './elo-chess'
import { fitForest, predictForest } from './forest'
import { fitGbdt, predictGbdt } from './gbdt'
import {
  captureGlickoChessState,
  fitGlickoChess,
  glickoChessProbabilities,
  glickoGamesFromChessRecords,
  parseGlickoChessState,
  predictFromGlickoChessState,
  updateGlickoChessFromState,
  walkGlickoChessGames,
} from './glicko-chess'
import { fitMlp, predictMlp } from './mlp'
import { fitOrderedLogit, orderedTrainingRows, predictOrderedLogit } from './ordered-logit'
import { loadChessModelState, parseChessBatchModelState, predictAllChessModelsFromState } from './chess-state'
import { trainMultinomial } from './study'
import { walkChess } from './walk'
import { assertProbabilityVector } from './probs'
import { predictMultinomial } from './logistic'
import { refreshChessModelState } from '../live/chess-model-state'

const CHESS_CONFIG = method030(methods.chess, 'chess')

function game(
  id: string,
  date: string,
  white: string,
  black: string,
  outcome: 'win' | 'draw' | 'loss',
): BacktestRecord {
  return {
    id,
    matchId: id,
    eventDate: date,
    eventName: 'Event',
    eventTier: 5,
    personId: white,
    opponentId: black,
    outcome,
    scoreable: true,
    resultLabel: outcome,
    timeControl: 'classical',
    homeId: null,
    sourceUrl: 'https://lichess.org/broadcast/event',
    checkedOn: '2026-12-01',
    credit: 'Lichess CC0',
    secondSourceUrl: null,
  }
}

function history(): BacktestRecord[] {
  const rows: BacktestRecord[] = []
  for (let day = 1; day <= 20; day += 1) {
    const date = `2024-0${day <= 9 ? 1 : 2}-${String(day <= 9 ? day : day - 9).padStart(2, '0')}`
    rows.push(game(`g${day}a`, date, 'Alpha', 'Beta', day % 5 === 0 ? 'draw' : day % 2 === 0 ? 'win' : 'loss'))
    rows.push(game(`g${day}b`, date, 'Gamma', 'Delta', day % 4 === 0 ? 'draw' : 'win'))
  }
  return rows
}

function close(left: number[], right: number[], digits = 10): void {
  expect(left).toHaveLength(right.length)
  for (let index = 0; index < left.length; index += 1) {
    expect(left[index]).toBeCloseTo(right[index] ?? Number.NaN, digits)
  }
}

describe('chess Elo champion state', () => {
  it('matches a full replay after incremental updates from saved state', () => {
    const records = history()
    const cutoff = '2024-01-09'
    const prefix = records.filter((row) => row.eventDate <= cutoff)
    const saved = parseEloChessState(
      JSON.parse(
        JSON.stringify(
          captureEloChessState({
            records: prefix,
            config: CHESS_CONFIG,
            championId: 'chess-0.3.0-draft',
            championVersion: '0.3.0-draft',
          }),
        ),
      ),
    )
    const updated = updateEloChessFromState(saved, records)
    const replayed = captureEloChessState({
      records,
      config: CHESS_CONFIG,
      championId: 'chess-0.3.0-draft',
      championVersion: '0.3.0-draft',
    })
    expect(updated.asOfDate).toBe(replayed.asOfDate)
    expect(updated.matchCount).toBe(replayed.matchCount)
    expect(updated.players).toEqual(replayed.players)
    expect(updated.results).toEqual(replayed.results)
    expect(updated.context.whiteElo).toBe(replayed.context.whiteElo)
    expect(updated.context.nu0).toBe(replayed.context.nu0)
    expect(updated.context.nuSlope).toBe(replayed.context.nuSlope)
    expect(updateEloChessFromState(updated, records)).toEqual(updated)

    const walked = walkChess({ config: CHESS_CONFIG, records })
    const beforeLater = updateEloChessFromState(saved, records.filter((row) => row.eventDate < '2024-02-01'))
    const sameDay = walked.filter((row) => row.date === '2024-02-01')
    expect(sameDay).toHaveLength(2)
    for (const row of sameDay) {
      close(predictEloChessFromState(beforeLater, { white: row.sideA, black: row.sideB, date: row.date }), row.champion)
      expect(eloChessGapFromState(beforeLater, { white: row.sideA, black: row.sideB, date: row.date })).toBeCloseTo(row.gap, 10)
    }
  })

  it('rebuilds the committed Elo state from the saved games', async () => {
    const saved = parseEloChessState(JSON.parse(readFileSync('data/live/elo-chess.json', 'utf8')))
    expect(saved.championId).toBe('chess-0.3.0-draft')
    expect(saved.window.windowMonths).toBe(12)
    expect(saved.results.length).toBe(saved.matchCount)
    expect(saved.results.every((row) => row.eventDate <= saved.asOfDate)).toBe(true)
    const replayed = captureEloChessState({
      records: recordsFromEloChessState(saved),
      config: saved.config,
      championId: saved.championId,
      championVersion: saved.championVersion,
    })
    expect(replayed.players).toEqual(saved.players)
    expect(replayed.matchCount).toBe(saved.matchCount)
    expect(replayed.context.whiteElo).toBe(saved.context.whiteElo)
    expect(replayed.context.nu0).toBe(saved.context.nu0)
    expect(replayed.context.nuSlope).toBe(saved.context.nuSlope)
  }, 180_000)

  it('matches a full champion replay from the chess archive', async () => {
    const chess = await readBacktestDataset(path.join(process.cwd(), 'data/backtests/chess.json'))
    const saved = parseEloChessState(JSON.parse(readFileSync('data/live/elo-chess.json', 'utf8')))
    const replayed = captureEloChessState({
      records: chess.records,
      config: saved.config,
      championId: saved.championId,
      championVersion: saved.championVersion,
    })
    expect(replayed.asOfDate).toBe(saved.asOfDate)
    expect(replayed.matchCount).toBe(saved.matchCount)
    expect(replayed.players).toEqual(saved.players)
    const prefix = chess.records.filter((record) => record.eventDate <= '2025-10-27')
    const updated = updateEloChessFromState(
      captureEloChessState({
        records: prefix,
        config: saved.config,
        championId: saved.championId,
        championVersion: saved.championVersion,
      }),
      chess.records,
    )
    expect(updated.players).toEqual(replayed.players)
    expect(updated.matchCount).toBe(replayed.matchCount)
    expect(updated.context.cells).toEqual(replayed.context.cells)
  }, 300_000)
})

describe('chess Glicko-2 state', () => {
  it('matches a full replay when it continues from saved state', () => {
    const records = history()
    const games = glickoGamesFromChessRecords(records)
    const prefix = games.filter((row) => row.date <= '2024-01-16')
    const full = walkGlickoChessGames(games)
    const trainFit = fitGlickoChess(full.filter((row) => row.date <= '2024-01-16'))
    const saved = parseGlickoChessState(JSON.parse(JSON.stringify(captureGlickoChessState(prefix, trainFit))))
    const continued = updateGlickoChessFromState(saved, games)
    const replayed = captureGlickoChessState(games, trainFit)
    expect(continued.state.players).toEqual(replayed.players)
    expect(continued.state.matchCount).toBe(replayed.matchCount)
    expect(continued.state.asOfDate).toBe(replayed.asOfDate)
    expect(updateGlickoChessFromState(continued.state, games).state).toEqual(continued.state)
    const later = full.filter((row) => row.date > '2024-01-16')
    expect(continued.snapshots).toEqual(later)
    let cursor = saved
    const laterDates = [...new Set(games.filter((row) => row.date > saved.asOfDate).map((row) => row.date))].sort()
    for (const date of laterDates) {
      const day = games.filter((row) => row.date === date)
      for (const row of day) {
        const snapshot = full.find((candidate) => candidate.id === row.id)
        expect(snapshot).toBeDefined()
        close(
          predictFromGlickoChessState(cursor, { white: row.sideA, black: row.sideB, date: row.date }),
          glickoChessProbabilities(snapshot!, trainFit),
        )
      }
      cursor = updateGlickoChessFromState(cursor, day).state
    }
  })

  it('rebuilds the committed chess Glicko-2 state from the game file', async () => {
    const chess = await readBacktestDataset(path.join(process.cwd(), 'data/backtests/chess.json'))
    const games = glickoGamesFromChessRecords(chess.records)
    const saved = parseGlickoChessState(JSON.parse(readFileSync('data/live/glicko-chess.json', 'utf8')))
    const trainFit = fitGlickoChess(walkGlickoChessGames(games.filter((game) => game.date <= '2025-10-27')))
    const rebuilt = captureGlickoChessState(games, trainFit)
    expect(saved.players).toEqual(rebuilt.players)
    expect(saved.matchCount).toBe(rebuilt.matchCount)
    expect(saved.asOfDate).toBe(rebuilt.asOfDate)
    expect(saved.whiteElo).toBe(trainFit.whiteElo)
    const prefix = games.filter((game) => game.date <= '2025-10-27')
    const fromPrefix = updateGlickoChessFromState(captureGlickoChessState(prefix, trainFit), games)
    expect(fromPrefix.state.players).toEqual(rebuilt.players)
    expect(fromPrefix.state.matchCount).toBe(rebuilt.matchCount)
  })
})

describe('chess batch-fit challenger state', () => {
  it('loads serialized batch-fit models to the same probabilities as a fresh fit', () => {
    const rows = []
    for (let index = 0; index < 180; index += 1) {
      const gap = (index % 21) / 10 - 1
      rows.push({
        id: `r${index}`,
        date: '2024-01-01',
        sport: 'chess' as const,
        format: 'classical' as const,
        sideA: 'White',
        sideB: 'Black',
        gap,
        home: 0,
        actual: gap > 0.35 ? 0 : gap < -0.35 ? 2 : 1,
        champion: [0.4, 0.3, 0.3],
        outcomeIds: ['White', 'draw', 'Black'],
      })
    }
    const logistic = trainMultinomial(rows)
    const labelled = rows.map((row) => ({ x: [row.gap], y: row.actual }))
    const fresh = {
      logistic,
      ordered: fitOrderedLogit(orderedTrainingRows(rows.map((row) => ({ x: [row.gap], actual: row.actual })))),
      gbdt: fitGbdt(labelled, 3, { rounds: 8, minLeaf: 8 }),
      forest: fitForest(labelled, 3, { trees: 8, minLeaf: 6, seed: 11 }),
      mlp: fitMlp(labelled, 3, { epochs: 40, hidden: 6 }),
    }
    const loaded = parseChessBatchModelState(
      JSON.parse(
        JSON.stringify({
          schema: 'chess-challenger-state/1',
          trainedThrough: '2024-01-01',
          trainN: rows.length,
          features: ['gap'],
          featureNote: 'batch-fit',
          logistic: { fit: fresh.logistic.fit },
          orderedLogit: fresh.ordered,
          gbdt: fresh.gbdt,
          forest: fresh.forest,
          mlp: fresh.mlp,
        }),
      ),
    )
    const features = [0.4]
    close(predictMultinomial(loaded.logistic.fit, [1, 0.4]), predictMultinomial(fresh.logistic.fit, [1, 0.4]))
    expect(predictOrderedLogit(loaded.orderedLogit, features)).toEqual(predictOrderedLogit(fresh.ordered, features))
    expect(predictGbdt(loaded.gbdt, features)).toEqual(predictGbdt(fresh.gbdt, features))
    expect(predictForest(loaded.forest, features)).toEqual(predictForest(fresh.forest, features))
    expect(predictMlp(loaded.mlp, features)).toEqual(predictMlp(fresh.mlp, features))
  })

  it('scores an upcoming game from the committed state files', () => {
    const state = loadChessModelState()
    expect(state.elo.championId).toBe('chess-0.3.0-draft')
    expect(state.challengers.trainN).toBe(1643)
    expect(state.challengers.trainedThrough).toBe('2025-10-27')
    expect(state.challengers.featureNote).toContain('does not refit')
    const upcoming = new Date(`${state.elo.asOfDate}T00:00:00.000Z`)
    upcoming.setUTCDate(upcoming.getUTCDate() + 1)
    const scored = predictAllChessModelsFromState(
      { white: 'Carlsen, Magnus', black: 'Nakamura, Hikaru', date: upcoming.toISOString().slice(0, 10) },
      state,
    )
    expect(scored.white).toBe('Carlsen, Magnus')
    expect(scored.black).toBe('Nakamura, Hikaru')
    expect(Object.keys(scored.models).sort()).toEqual(
      ['chess-0.3.0-draft', 'gbdt-softmax', 'glicko-2', 'logistic-multinomial', 'mlp-hidden', 'ordered-logit', 'random-forest'].sort(),
    )
    for (const probabilities of Object.values(scored.models)) assertProbabilityVector(probabilities, 3)
  }, 30_000)

  it('matches a full refit of the committed batch-fit models', async () => {
    const chess = await readBacktestDataset(path.join(process.cwd(), 'data/backtests/chess.json'))
    const track = JSON.parse(readFileSync('data/live/track.json', 'utf8')) as {
      models: { id: string; sport: string; role: string; parameters: typeof CHESS_CONFIG }[]
    }
    const champion = track.models.find((model) => model.sport === 'chess' && model.role === 'champion')
    expect(champion?.id).toBe('chess-0.4.0-draft')
    const rows = walkChess({ config: champion!.parameters, records: chess.records })
    const train = rows.filter((row) => row.date <= '2025-10-27')
    expect(train).toHaveLength(1643)
    const saved = parseChessBatchModelState(JSON.parse(readFileSync('data/live/chess-challenger-state.json', 'utf8')))
    const logistic = trainMultinomial(train)
    const labelled = train.map((row) => ({ x: [row.gap], y: row.actual }))
    const features = [0.25]
    close(predictMultinomial(saved.logistic.fit, [1, 0.25]), predictMultinomial(logistic.fit, [1, 0.25]), 8)
    close(
      predictOrderedLogit(saved.orderedLogit, features),
      predictOrderedLogit(fitOrderedLogit(orderedTrainingRows(train.map((row) => ({ x: [row.gap], actual: row.actual })))), features),
      8,
    )
    close(predictGbdt(saved.gbdt, features), predictGbdt(fitGbdt(labelled, 3), features), 8)
    close(predictForest(saved.forest, features), predictForest(fitForest(labelled, 3), features), 8)
    close(predictMlp(saved.mlp, features), predictMlp(fitMlp(labelled, 3), features), 8)
  }, 180_000)
})

describe('saved-state chess predictions', () => {
  it('matches a full walk on a later toy game', () => {
    const records = history()
    const savedElo = captureEloChessState({
      records: records.filter((row) => row.eventDate < '2024-02-11'),
      config: CHESS_CONFIG,
      championId: 'chess-0.3.0-draft',
      championVersion: '0.3.0-draft',
    })
    const walked = walkChess({ config: CHESS_CONFIG, records })
    const row = walked.find((candidate) => candidate.id === 'g20a')
    expect(row).toBeDefined()
    close(predictEloChessFromState(savedElo, { white: row!.sideA, black: row!.sideB, date: row!.date }), row!.champion)
    const games = glickoGamesFromChessRecords(records)
    const fit = fitGlickoChess(walkGlickoChessGames(games.filter((game) => game.date <= '2024-01-16')))
    const glicko = captureGlickoChessState(
      games.filter((game) => game.date < '2024-02-11'),
      fit,
    )
    const snapshot = walkGlickoChessGames(games).find((candidate) => candidate.id === 'g20a')
    expect(snapshot).toBeDefined()
    close(
      predictFromGlickoChessState(glicko, { white: 'Alpha', black: 'Beta', date: '2024-02-11' }),
      glickoChessProbabilities(snapshot!, fit),
    )
  })
})

describe('nightly chess state refresh', () => {
  it('advances saved state without changing the champion or locked probabilities', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'botp-chess-state-'))
    try {
      await mkdir(path.join(root, 'data/live'), { recursive: true })
      await mkdir(path.join(root, 'data/backtests'), { recursive: true })
      for (const file of [
        'data/backtests/chess.json',
        'data/live/track.json',
        'data/live/elo-chess.json',
        'data/live/glicko-chess.json',
        'data/live/chess-challenger-state.json',
      ]) {
        await cp(path.join(process.cwd(), file), path.join(root, file))
      }
      const trackBefore = await readFile(path.join(root, 'data/live/track.json'), 'utf8')
      const track = JSON.parse(trackBefore) as {
        models: { id: string; sport: string; role: string }[]
        predictions: { id: string; modelId: string; probabilities: unknown }[]
      }
      const locked = track.predictions.filter((row) => row.modelId === 'chess-0.3.0-draft')
      expect(track.models.find((model) => model.sport === 'chess' && model.role === 'champion')?.id).toBe('chess-0.4.0-draft')
      expect(locked.length).toBeGreaterThan(0)

      const first = await refreshChessModelState(root, { incremental: true, quiet: true })
      const second = await refreshChessModelState(root, { incremental: true, quiet: true })
      expect(first.incremental).toBe(true)
      expect(second.incremental).toBe(true)
      expect(first.wroteChallengers).toBe(false)
      expect(second.eloAsOfDate).toBe(first.eloAsOfDate)
      expect(second.matchCount).toBe(first.matchCount)
      expect(await readFile(path.join(root, 'data/live/track.json'), 'utf8')).toBe(trackBefore)
      const trackAfter = JSON.parse(await readFile(path.join(root, 'data/live/track.json'), 'utf8')) as typeof track
      expect(trackAfter.models.find((model) => model.sport === 'chess' && model.role === 'champion')?.id).toBe('chess-0.4.0-draft')
      expect(trackAfter.predictions.filter((row) => row.modelId === 'chess-0.3.0-draft')).toEqual(locked)

      const nightly = readFileSync('src/scripts/refresh-nightly.ts', 'utf8')
      expect(nightly).toContain('refreshChessModelState')
      expect(nightly).toContain('incremental: true')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
