import { readFileSync } from 'node:fs'
import path from 'node:path'

import { eloChessGapFromState, parseEloChessState, predictEloChessFromState, type EloChessState } from './elo-chess'
import { predictGbdt, type GbdtFit } from './gbdt'
import { parseGlickoChessState, predictFromGlickoChessState, type GlickoChessState } from './glicko-chess'
import { predictMultinomial, type MultinomialFit } from './logistic'
import { predictMlp, type MlpFit } from './mlp'
import { predictOrderedLogit, type OrderedLogitFit } from './ordered-logit'
import { predictForest, type ForestFit } from './forest'

/**
 * The five batch-fit chess challengers. Their saved weights and trees are
 * paired with the incrementally updated Elo rating gap. Scoring an upcoming
 * game reads these artifacts and does not refit the 1,643-game training prefix.
 */
export type ChessBatchModelState = {
  schema: 'chess-challenger-state/1'
  trainedThrough: string
  trainN: number
  features: ['gap']
  featureNote: string
  logistic: {
    fit: MultinomialFit
  }
  orderedLogit: OrderedLogitFit
  gbdt: GbdtFit
  forest: ForestFit
  mlp: MlpFit
}

export type ChessModelStateBundle = {
  elo: EloChessState
  glicko: GlickoChessState
  challengers: ChessBatchModelState
}

export const CHESS_STATE_PATHS = {
  elo: 'data/live/elo-chess.json',
  glicko: 'data/live/glicko-chess.json',
  challengers: 'data/live/chess-challenger-state.json',
} as const

export function parseChessBatchModelState(value: unknown): ChessBatchModelState {
  if (!value || typeof value !== 'object') throw new Error('Chess challenger state must be an object.')
  const saved = value as Partial<ChessBatchModelState>
  if (saved.schema !== 'chess-challenger-state/1') throw new Error('Unknown chess challenger state schema.')
  if (!saved.trainedThrough || typeof saved.trainN !== 'number' || !saved.logistic || !saved.orderedLogit || !saved.gbdt || !saved.forest || !saved.mlp) {
    throw new Error('Chess challenger state is missing a fitted model.')
  }
  return saved as ChessBatchModelState
}

export function loadChessModelState(root = process.cwd()): ChessModelStateBundle {
  return {
    elo: parseEloChessState(JSON.parse(readFileSync(path.join(root, CHESS_STATE_PATHS.elo), 'utf8'))),
    glicko: parseGlickoChessState(JSON.parse(readFileSync(path.join(root, CHESS_STATE_PATHS.glicko), 'utf8'))),
    challengers: parseChessBatchModelState(JSON.parse(readFileSync(path.join(root, CHESS_STATE_PATHS.challengers), 'utf8'))),
  }
}

/**
 * Score one upcoming chess game across all seven models from saved disk
 * state. Order is White, draw, Black. This does not read the historical
 * game archive and does not refit.
 */
export function predictAllChessModelsFromState(
  fixture: { white: string; black: string; date: string },
  state: ChessModelStateBundle = loadChessModelState(),
): {
  white: string
  black: string
  gap: number
  models: Record<string, number[]>
} {
  const gap = eloChessGapFromState(state.elo, fixture)
  const features = [gap]
  return {
    white: fixture.white,
    black: fixture.black,
    gap,
    models: {
      [state.elo.championId]: predictEloChessFromState(state.elo, fixture),
      'logistic-multinomial': predictMultinomial(state.challengers.logistic.fit, [1, gap]),
      'gbdt-softmax': predictGbdt(state.challengers.gbdt, features),
      'glicko-2': predictFromGlickoChessState(state.glicko, fixture),
      'ordered-logit': predictOrderedLogit(state.challengers.orderedLogit, features),
      'mlp-hidden': predictMlp(state.challengers.mlp, features),
      'random-forest': predictForest(state.challengers.forest, features),
    },
  }
}
