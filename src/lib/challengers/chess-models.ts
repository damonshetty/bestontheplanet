import { fitForest, predictForest, type ForestFit } from './forest'
import { fitGbdt, predictGbdt, type GbdtFit } from './gbdt'
import { fitGlickoChess, predictGlickoChess, walkGlickoChess, type GlickoChessFit, type GlickoSnapshot } from './glicko-chess'
import { fitMlp, predictMlp, type MlpFit } from './mlp'
import { fitOrderedLogit, orderedTrainingRows, predictOrderedLogit, type OrderedLogitFit } from './ordered-logit'
import type { FeatureRow } from './study'

export const CHESS_MODEL_IDS = [
  'gbdt-softmax',
  'glicko-2',
  'ordered-logit',
  'mlp-hidden',
  'random-forest',
] as const

export type ChessModelId = (typeof CHESS_MODEL_IDS)[number]

export const CHESS_MODEL_LABEL: Record<ChessModelId, string> = {
  'gbdt-softmax': 'Gradient-boosted trees',
  'glicko-2': 'Glicko-2',
  'ordered-logit': 'Ordered logit',
  'mlp-hidden': 'Small neural net',
  'random-forest': 'Random forest',
}

export const CHESS_MODEL_DESCRIPTION: Record<ChessModelId, string> = {
  'gbdt-softmax': 'Shallow softmax trees, depth 3, learning rate 0.08, L2 leaves.',
  'glicko-2': 'True Glicko-2 rating, RD and volatility, then White edge and a draw curve.',
  'ordered-logit': 'Cumulative link: Black win, then draw, then White win.',
  'mlp-hidden': 'One hidden layer, fixed seed, L2, softmax outputs.',
  'random-forest': 'Fixed-seed bagged trees with training-set temperature scaling.',
}

export type ChessChallengerFits = {
  gbdt: GbdtFit
  glicko: GlickoChessFit
  ordered: OrderedLogitFit
  mlp: MlpFit
  forest: ForestFit
  snapshots: Map<string, GlickoSnapshot>
}

function featuresOf(row: FeatureRow): number[] {
  return [row.gap]
}

function labelled(rows: FeatureRow[]): { x: number[]; y: number }[] {
  return rows.map((row) => ({ x: featuresOf(row), y: row.actual }))
}

/** Fit every extra chess challenger on the training prefix only. */
export function fitChessChallengers(train: FeatureRow[], allRows: FeatureRow[]): ChessChallengerFits {
  if (train.length === 0) throw new Error('Chess challenger training has no rows.')
  const snapshots = walkGlickoChess(allRows)
  const byId = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]))
  const trainSnapshots = train.map((row) => {
    const snapshot = byId.get(row.id)
    if (!snapshot) throw new Error(`Glicko-2 snapshot missing for training game ${row.id}.`)
    return snapshot
  })
  return {
    gbdt: fitGbdt(labelled(train), 3),
    glicko: fitGlickoChess(trainSnapshots),
    ordered: fitOrderedLogit(orderedTrainingRows(train.map((row) => ({ x: featuresOf(row), actual: row.actual })))),
    mlp: fitMlp(labelled(train), 3),
    forest: fitForest(labelled(train), 3),
    snapshots: byId,
  }
}

export function predictChessChallenger(fits: ChessChallengerFits, id: ChessModelId, row: FeatureRow): number[] {
  const features = featuresOf(row)
  if (id === 'gbdt-softmax') return predictGbdt(fits.gbdt, features)
  if (id === 'glicko-2') return predictGlickoChess(fits.snapshots, fits.glicko, row.id)
  if (id === 'ordered-logit') return predictOrderedLogit(fits.ordered, features)
  if (id === 'mlp-hidden') return predictMlp(fits.mlp, features)
  return predictForest(fits.forest, features)
}
