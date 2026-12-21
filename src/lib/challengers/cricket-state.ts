import { readFileSync } from 'node:fs'
import path from 'node:path'

import { eloCricketGapFromState, parseEloCricketState, predictEloCricketFromState, type EloCricketState } from './elo-cricket'
import { predictGbdt, type GbdtFit } from './gbdt'
import { parseGlickoCricketState, predictFromGlickoCricketState, type GlickoCricketState } from './glicko-cricket'
import { predictBinary } from './logistic'
import { predictMlp, type MlpFit } from './mlp'
import { predictBinaryOrderedLogit, type BinaryOrderedLogitFit } from './ordered-logit'
import { predictForest, type ForestFit } from './forest'
import type { LogisticFit } from './logistic'

/**
 * The five batch-fit cricket challengers. Their saved weights and trees are
 * paired with the incrementally updated Elo rating gap and home flag. Scoring
 * an upcoming match reads these artifacts and does not refit the 6,127-match
 * training prefix.
 */
export type CricketBatchModelState = {
  schema: 'cricket-challenger-state/1'
  trainedThrough: string
  trainN: number
  features: ['gap', 'home']
  featureNote: string
  logistic: {
    homeUsed: boolean
    fit: LogisticFit
  }
  orderedLogit: BinaryOrderedLogitFit
  gbdt: GbdtFit
  forest: ForestFit
  mlp: MlpFit
}

export type CricketModelStateBundle = {
  elo: EloCricketState
  glicko: GlickoCricketState
  challengers: CricketBatchModelState
}

export const CRICKET_STATE_PATHS = {
  elo: 'data/live/elo-cricket.json',
  glicko: 'data/live/glicko-cricket.json',
  challengers: 'data/live/cricket-challenger-state.json',
} as const

function homeSign(homeId: string | null | undefined, sideA: string, sideB: string): number {
  if (homeId === sideA) return 1
  if (homeId === sideB) return -1
  return 0
}

export function parseCricketBatchModelState(value: unknown): CricketBatchModelState {
  if (!value || typeof value !== 'object') throw new Error('Cricket challenger state must be an object.')
  const saved = value as Partial<CricketBatchModelState>
  if (saved.schema !== 'cricket-challenger-state/1') throw new Error('Unknown cricket challenger state schema.')
  if (!saved.trainedThrough || typeof saved.trainN !== 'number' || !saved.logistic || !saved.orderedLogit || !saved.gbdt || !saved.forest || !saved.mlp) {
    throw new Error('Cricket challenger state is missing a fitted model.')
  }
  return saved as CricketBatchModelState
}

export function loadCricketModelState(root = process.cwd()): CricketModelStateBundle {
  return {
    elo: parseEloCricketState(JSON.parse(readFileSync(path.join(root, CRICKET_STATE_PATHS.elo), 'utf8'))),
    glicko: parseGlickoCricketState(JSON.parse(readFileSync(path.join(root, CRICKET_STATE_PATHS.glicko), 'utf8'))),
    challengers: parseCricketBatchModelState(JSON.parse(readFileSync(path.join(root, CRICKET_STATE_PATHS.challengers), 'utf8'))),
  }
}

function logisticProbabilities(saved: CricketBatchModelState, gap: number, home: number): number[] {
  const features = saved.logistic.homeUsed ? [gap, home] : [gap]
  const sideA = predictBinary(saved.logistic.fit.coefficients, features)
  return [sideA, 1 - sideA]
}

/**
 * Score one upcoming cricket fixture across all seven models from saved disk
 * state. This does not read the historical match archive and does not refit.
 */
export function predictAllCricketModelsFromState(
  fixture: { sideA: string; sideB: string; date: string; homeId?: string | null },
  state: CricketModelStateBundle = loadCricketModelState(),
): {
  sideA: string
  sideB: string
  gap: number
  home: number
  models: Record<string, number[]>
} {
  const [sideA, sideB] = [fixture.sideA, fixture.sideB].sort((left, right) => left.localeCompare(right))
  const home = homeSign(fixture.homeId, sideA, sideB)
  const gap = eloCricketGapFromState(state.elo, { sideA, sideB, date: fixture.date })
  const features = [gap, home]
  return {
    sideA,
    sideB,
    gap,
    home,
    models: {
      [state.elo.championId]: predictEloCricketFromState(state.elo, { sideA, sideB, date: fixture.date }),
      'logistic-rating-gap': logisticProbabilities(state.challengers, gap, home),
      'gbdt-softmax': predictGbdt(state.challengers.gbdt, features),
      'glicko-2': predictFromGlickoCricketState(state.glicko, { sideA, sideB, date: fixture.date, home }),
      'ordered-logit': predictBinaryOrderedLogit(state.challengers.orderedLogit, features),
      'mlp-hidden': predictMlp(state.challengers.mlp, features),
      'random-forest': predictForest(state.challengers.forest, features),
    },
  }
}
