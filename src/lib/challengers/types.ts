export type MetricTriple = {
  n: number
  logLoss: number | null
  brier: number | null
  accuracy: number | null
}

export type FormatSlice = {
  format: 'test' | 'odi' | 't20' | 'classical'
  label: string
  metrics: MetricTriple
}

export type ModelScorePublic = {
  id: string
  label: string
  role: 'champion' | 'challenger' | 'baseline'
  /** One-line description for the comparison table. */
  description?: string
  overall: MetricTriple
  byFormat: FormatSlice[]
  /** Champion log loss minus this model's log loss. Positive means a lower loss than the champion. */
  logLossGainVsChampion: number | null
  /** 1 − model log loss / baseline log loss. Chess uses the draw-rate baseline. */
  skillVsBaseline: number | null
  /** True when the held-out gain is at least 0.01. This does not promote the model. */
  beatsChampionBy001: boolean
}

export type ChallengerStudyPublic = {
  sport: 'cricket' | 'chess'
  championId: string
  championVersion: string
  cutoff: string
  trainFrom: string
  trainTo: string
  trainN: number
  testFrom: string
  testTo: string
  testN: number
  features: string
  homeUsed: boolean
  homeNote: string
  outcomes: string
  models: ModelScorePublic[]
}

export type ChallengerSidePublic = {
  id: string
  champion: number
  logistic: number
}

export type ChallengerMatchPublic = {
  id: string
  sport: 'cricket' | 'chess'
  fixture: string
  format: string | null
  startsAt: string
  championModel: string
  /** The fit uses matches strictly before this UK date. */
  trainedBefore: string
  homeUsed: boolean
  sides: ChallengerSidePublic[]
}

export type ChallengerPublic = {
  schema: 'challenger-public/1'
  promotion: 'manual-only'
  promotionNote: string
  studies: ChallengerStudyPublic[]
  matches: ChallengerMatchPublic[]
}
