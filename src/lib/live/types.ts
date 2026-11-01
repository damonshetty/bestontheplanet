import type { CalibrationBucket } from '../predictions/metrics'
import type { TuneCandidate } from '../predictions/tune'
import type { ChessTimeControl, CricketFormat, ScoringConfig } from '../scoring/types'

/**
 * Private track record for real open-data forecasts.
 * `publicSite` stays false. The public pages do not read this file.
 * `ownerApproved` records a later decision. It does not publish anything.
 */
export type LiveTrack = {
  schema: 'live-track/1'
  publication: 'private'
  publicSite: false
  noindex: true
  ownerApproved: boolean
  approvedAt: string | null
  approvalNote: string | null
  updatedAt: string
  fixtures: LiveFixture[]
  predictions: LivePrediction[]
  evaluations: LiveEvaluation[]
  models: LiveModel[]
  scoreboard: ModelScore[]
}

export type LiveFixture = {
  id: string
  sport: 'cricket' | 'chess'
  name: string
  eventName: string
  /** ISO timestamp. A prediction is locked only while `now` is strictly earlier. */
  startsAt: string
  status: 'scheduled' | 'completed' | 'void'
  entrants: { personId: string; side: 'a' | 'b' }[]
  cricketFormat?: CricketFormat
  timeControl?: ChessTimeControl
  eventTier: number
  homeId: string | null
  sourceUrl: string
  checkedOn: string
  credit: string
  enteredBy: 'admin' | 'lichess'
  venue: string | null
  city: string | null
  /** Lichess game id, when the broadcast named one. */
  externalId: string | null
  resultId: string | null
  /** True once the start time passed with no locked prediction for the champion of that moment. */
  lockMissed: boolean
}

export type LivePrediction = {
  id: string
  fixtureId: string
  sport: 'cricket' | 'chess'
  modelId: string
  modelVersion: string
  locked: true
  lockedAt: string
  startsAt: string
  probabilities: { id: string; probability: number }[]
  predictedScore: Record<string, unknown> | null
  ratingsUsed: {
    personId: string
    rating: number
    deviation: number | null
    low: number | null
    high: number | null
  }[]
  /** Live rows are not replays. A missed start is left unlocked rather than backfilled. */
  replay: false
}

export type LiveEvaluation = {
  id: string
  predictionId: string
  fixtureId: string
  modelId: string
  modelVersion: string
  sport: 'cricket' | 'chess'
  evaluatedAt: string
  actualId: string
  brier: number
  logLoss: number
  correct: boolean
  probabilityOfActual: number
  favouriteId: string
  favouriteProbability: number
  bucket: string
  resultId: string
}

export type LiveModel = {
  id: string
  sport: 'cricket' | 'chess'
  versionLabel: string
  role: 'champion' | 'retired'
  parameters: ScoringConfig
  promotedAt: string
  heldOut: {
    counted: number
    accuracy: number | null
    brier: number | null
    logLoss: number | null
    gain: number | null
    candidate: TuneCandidate
    comparedWith: TuneCandidate | null
  } | null
  notes: string
}

export type ModelScore = {
  modelId: string
  versionLabel: string
  sport: 'cricket' | 'chess'
  role: 'champion' | 'retired'
  n: number
  accuracy: number | null
  brier: number | null
  logLoss: number | null
  calibration: CalibrationBucket[]
}

export type LockedRow = {
  id: string
  fixtureId: string
  sport: 'cricket' | 'chess'
  name: string
  startsAt: string
  modelId: string
  modelVersion: string
  outcomes: { id: string; probability: number }[]
}

export type CycleReport = {
  at: string
  fixturesAdded: string[]
  fixtureConflicts: string[]
  locked: LockedRow[]
  missed: string[]
  evaluated: string[]
  ambiguousResults: string[]
  retune: {
    sport: 'cricket' | 'chess'
    promoted: boolean
    versionLabel: string
    gain: number | null
    summary: string
  }[]
  scoreboard: ModelScore[]
}
