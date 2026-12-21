import { fitForest, predictForest, type ForestFit } from './forest'
import { fitGbdt, predictGbdt, type GbdtFit } from './gbdt'
import { fitGlickoCricket, predictGlickoCricket, walkGlickoCricket, type GlickoCricketFit, type GlickoCricketSnapshot } from './glicko-cricket'
import { fitMlp, predictMlp, type MlpFit } from './mlp'
import { fitBinaryOrderedLogit, predictBinaryOrderedLogit, type BinaryOrderedLogitFit } from './ordered-logit'
import type { FeatureRow } from './study'

export const CRICKET_MODEL_IDS = [
  'gbdt-softmax',
  'glicko-2',
  'ordered-logit',
  'mlp-hidden',
  'random-forest',
] as const

export type CricketModelId = (typeof CRICKET_MODEL_IDS)[number]

export const CRICKET_MODEL_LABEL: Record<CricketModelId, string> = {
  'gbdt-softmax': 'Gradient-boosted trees',
  'glicko-2': 'Glicko-2',
  'ordered-logit': 'Ordered logit',
  'mlp-hidden': 'Small neural net',
  'random-forest': 'Random forest',
}

export const CRICKET_MODEL_DESCRIPTION: Record<CricketModelId, string> = {
  'gbdt-softmax': 'Shallow softmax trees on the rating gap and home flag, depth 3, learning rate 0.08, L2 leaves.',
  'glicko-2': 'True Glicko-2 rating, RD and volatility, then a home edge fit on training matches. Cricket has no draw.',
  'ordered-logit':
    'Two-outcome cumulative link: one cut between a win for side B and a win for side A. Draws are not scored.',
  'mlp-hidden': 'One hidden layer, fixed seed, L2, two-way softmax on the rating gap and home flag.',
  'random-forest': 'Fixed-seed bagged trees with training-set temperature scaling.',
}

export type CricketChallengerFits = {
  gbdt: GbdtFit
  glicko: GlickoCricketFit
  ordered: BinaryOrderedLogitFit
  mlp: MlpFit
  forest: ForestFit
  snapshots: Map<string, GlickoCricketSnapshot>
}

function featuresOf(row: FeatureRow): number[] {
  return [row.gap, row.home]
}

function labelled(rows: FeatureRow[]): { x: number[]; y: number }[] {
  return rows.map((row) => ({ x: featuresOf(row), y: row.actual }))
}

/** Fit every extra cricket challenger on the training prefix only. */
export function fitCricketChallengers(train: FeatureRow[], allRows: FeatureRow[]): CricketChallengerFits {
  if (train.length === 0) throw new Error('Cricket challenger training has no rows.')
  const snapshots = walkGlickoCricket(allRows)
  const byId = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]))
  const trainSnapshots = train.map((row) => {
    const snapshot = byId.get(row.id)
    if (!snapshot) throw new Error(`Glicko-2 snapshot missing for training match ${row.id}.`)
    return snapshot
  })
  return {
    gbdt: fitGbdt(labelled(train), 2),
    glicko: fitGlickoCricket(trainSnapshots),
    ordered: fitBinaryOrderedLogit(labelled(train)),
    mlp: fitMlp(labelled(train), 2),
    forest: fitForest(labelled(train), 2),
    snapshots: byId,
  }
}

export function predictCricketChallenger(fits: CricketChallengerFits, id: CricketModelId, row: FeatureRow): number[] {
  const features = featuresOf(row)
  if (id === 'gbdt-softmax') return predictGbdt(fits.gbdt, features)
  if (id === 'glicko-2') return predictGlickoCricket(fits.snapshots, fits.glicko, row.id)
  if (id === 'ordered-logit') return predictBinaryOrderedLogit(fits.ordered, features)
  if (id === 'mlp-hidden') return predictMlp(fits.mlp, features)
  return predictForest(fits.forest, features)
}
