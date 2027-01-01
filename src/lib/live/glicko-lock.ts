import { readFileSync } from 'node:fs'
import path from 'node:path'

import type { BacktestRecord } from '../backtests/types'
import {
  glickoGamesFromChessRecords,
  parseGlickoChessState,
  predictFromGlickoChessState,
  updateGlickoChessFromState,
  type GlickoChessState,
} from '../challengers/glicko-chess'
import { parseGlickoCricketState, predictFromGlickoCricketState, type GlickoCricketState } from '../challengers/glicko-cricket'
import { ukDay } from '../format'
import type { LiveFixture, LiveModel, LivePrediction } from './types'

export type GlickoLockState = {
  cricket: GlickoCricketState
  chess: GlickoChessState
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000
}

function homeSign(homeId: string | null, sideA: string, sideB: string): number {
  if (homeId === sideA) return 1
  if (homeId === sideB) return -1
  return 0
}

function readPlayer(
  saved: { rating: number; rd: number },
  fallback: { rating: number; rd: number },
): { rating: number; deviation: number; low: number; high: number } {
  const rating = saved.rating
  const deviation = saved.rd
  return {
    rating,
    deviation,
    low: rating - 1.96 * deviation,
    high: rating + 1.96 * deviation,
  }
}

/** Advance chess Glicko-2 in memory from the current game file. Does not write the track. */
export function advanceChessGlicko(state: GlickoChessState, records: BacktestRecord[]): GlickoChessState {
  return updateGlickoChessFromState(state, glickoGamesFromChessRecords(records)).state
}

export function loadGlickoLockState(root = process.cwd()): GlickoLockState {
  return {
    cricket: parseGlickoCricketState(JSON.parse(readFileSync(path.join(root, 'data/live/glicko-cricket.json'), 'utf8'))),
    chess: parseGlickoChessState(JSON.parse(readFileSync(path.join(root, 'data/live/glicko-chess.json'), 'utf8'))),
  }
}

/**
 * Lock one upcoming fixture from the saved Glicko-2 state. Cricket uses the
 * training-fit home offset stored on that state. Chess uses the training-fit
 * White offset and draw curve. Ratings on the fixture date use earlier dates only.
 */
export function buildGlickoPrediction(
  fixture: LiveFixture,
  model: LiveModel,
  state: GlickoLockState,
  now: string,
): LivePrediction {
  const sideA = fixture.entrants.find((entrant) => entrant.side === 'a') ?? fixture.entrants[0]
  const sideB = fixture.entrants.find((entrant) => entrant.side === 'b') ?? fixture.entrants[1]
  if (!sideA || !sideB) throw new Error(`Fixture ${fixture.id} needs two sides.`)
  const startsOn = ukDay(fixture.startsAt) ?? fixture.startsAt.slice(0, 10)

  if (fixture.sport === 'cricket') {
    const [alphaA, alphaB] = [sideA.personId, sideB.personId].sort((left, right) => left.localeCompare(right))
    const home = homeSign(fixture.homeId, alphaA, alphaB)
    const probabilities = predictFromGlickoCricketState(state.cricket, {
      sideA: alphaA,
      sideB: alphaB,
      date: startsOn,
      home,
    })
    const teamA = state.cricket.teams[alphaA] ?? { rating: 1500, rd: 350, sigma: 0.06, lastDate: null }
    const teamB = state.cricket.teams[alphaB] ?? { rating: 1500, rd: 350, sigma: 0.06, lastDate: null }
    const rounded = probabilities.map(round6)
    const drift = round6(1 - rounded.reduce((sum, value) => sum + value, 0))
    rounded[rounded.length - 1] = round6(rounded[rounded.length - 1] + drift)
    const byId = new Map([
      [alphaA, rounded[0]],
      [alphaB, rounded[1]],
    ])
    return {
      id: `pred-${fixture.id}-${model.id}`,
      fixtureId: fixture.id,
      sport: fixture.sport,
      modelId: model.id,
      modelVersion: model.versionLabel,
      locked: true,
      lockedAt: now,
      startsAt: fixture.startsAt,
      probabilities: fixture.entrants.map((entrant) => ({
        id: entrant.personId,
        probability: byId.get(entrant.personId) ?? 0,
      })),
      predictedScore: null,
      ratingsUsed: [
        { personId: alphaA, ...readPlayer(teamA, teamA) },
        { personId: alphaB, ...readPlayer(teamB, teamB) },
      ],
      replay: false,
    }
  }

  const white = sideA.personId
  const black = sideB.personId
  const probabilities = predictFromGlickoChessState(state.chess, { white, black, date: startsOn })
  const whiteState = state.chess.players[white] ?? { rating: 1500, rd: 350, sigma: 0.06, lastDate: null }
  const blackState = state.chess.players[black] ?? { rating: 1500, rd: 350, sigma: 0.06, lastDate: null }
  const rounded = probabilities.map(round6)
  const drift = round6(1 - rounded.reduce((sum, value) => sum + value, 0))
  rounded[rounded.length - 1] = round6(rounded[rounded.length - 1] + drift)
  return {
    id: `pred-${fixture.id}-${model.id}`,
    fixtureId: fixture.id,
    sport: fixture.sport,
    modelId: model.id,
    modelVersion: model.versionLabel,
    locked: true,
    lockedAt: now,
    startsAt: fixture.startsAt,
    probabilities: [
      { id: white, probability: rounded[0] },
      { id: 'draw', probability: rounded[1] },
      { id: black, probability: rounded[2] },
    ],
    predictedScore: null,
    ratingsUsed: [
      { personId: white, ...readPlayer(whiteState, whiteState) },
      { personId: black, ...readPlayer(blackState, blackState) },
    ],
    replay: false,
  }
}
