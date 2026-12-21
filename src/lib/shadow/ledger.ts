import { scoreOutcomes } from '../predictions/metrics'
import { aggregateMetrics } from '../predictions/metrics'
import type { CalibrationBucket } from '../predictions/metrics'
import type { LiveTrack } from '../live/types'

/**
 * Shadow champion-versus-challenger ledger.
 *
 * The challenger forecast for a fixture is written once, beside the champion's
 * locked forecast, and only while the fixture has not started. It is never the
 * official forecast: the public forecast pages and the track record read
 * data/live/track.json, which this module never writes.
 *
 * Nothing here promotes a model. The gate only says whether the challenger is
 * eligible, and a promotion still needs a recorded human sign-off followed by a
 * manual change.
 */

export const SHADOW_PATH = 'data/live/shadow-leaderboard.json'
export const CHALLENGER_IDS = {
  cricket: 'logistic-rating-gap',
  chess: 'logistic-multinomial',
} as const

export const GATE_LOG_LOSS_BAR = 0.01
/** Minimum paired, resolved shadow forecasts before the gate can call a challenger eligible. */
export const GATE_MIN_SAMPLE = 30
export const ROLLING_WINDOWS = [30, 90] as const

export type Sport = 'cricket' | 'chess'

export type ShadowForecast = {
  id: string
  fixtureId: string
  sport: Sport
  challengerId: string
  championPredictionId: string
  championModelId: string
  /** When the shadow forecast was written. Always before startsAt. */
  shadowLockedAt: string
  championLockedAt: string
  startsAt: string
  /** Always false. The official forecast is the champion's locked prediction. */
  official: false
  trainedBefore: string
  trainN: number
  homeUsed: boolean
  probabilities: { id: string; probability: number }[]
}

export type ShadowScore = {
  fixtureId: string
  sport: Sport
  startsAt: string
  scoredAt: string
  actualId: string
  resultId: string
  champion: { predictionId: string; modelId: string; probabilityOfActual: number; logLoss: number; brier: number }
  challenger: { shadowId: string; probabilityOfActual: number; logLoss: number; brier: number }
}

export type SkippedShadow = {
  fixtureId: string
  sport: Sport
  reason: 'started-before-shadow' | 'no-champion-lock' | 'void' | 'challenger-error'
  notedAt: string
}

export type WindowScore = {
  window: 'all' | 'last-30' | 'last-90'
  n: number
  complete: boolean
  champion: { logLoss: number | null; brier: number | null }
  challenger: { logLoss: number | null; brier: number | null }
  /** Champion log loss minus challenger log loss. Positive means the challenger is better. */
  logLossGain: number | null
  brierGain: number | null
}

export type GateStatus = 'insufficient-sample' | 'not-eligible' | 'eligible-awaiting-sign-off'

export type GateResult = {
  sport: Sport
  status: GateStatus
  eligible: boolean
  n: number
  minSample: number
  bar: number
  championLogLoss: number | null
  challengerLogLoss: number | null
  logLossGain: number | null
  reason: string
  /** Always false. The gate never promotes. */
  autoPromoted: false
  promotion: 'manual-only'
  signOff: SignOff | null
}

export type SignOff = {
  decision: 'approve' | 'decline'
  by: string
  at: string
  note: string
}

export type DecisionEntry = {
  at: string
  sport: Sport
  kind: 'gate-status' | 'sign-off' | 'promotion-applied'
  from?: GateStatus | null
  to?: GateStatus
  decision?: 'approve' | 'decline'
  by?: string
  n: number
  logLossGain: number | null
  note: string
  /** Always false for entries this code writes. */
  promoted: false
}

export type SportLeaderboard = {
  sport: Sport
  championId: string
  challengerId: string
  shadowLocked: number
  awaitingResult: number
  skipped: number
  windows: WindowScore[]
  calibration: {
    bins: string
    champion: CalibrationBucket[]
    challenger: CalibrationBucket[]
  }
  gate: GateResult
}

export type ShadowLedger = {
  schema: 'shadow-leaderboard/1'
  publication: 'shadow'
  publicSite: false
  noindex: true
  officialForecast: 'champion'
  promotion: 'manual-only'
  autoPromote: false
  updatedAt: string
  rules: {
    lock: string
    score: string
    gate: string
  }
  forecasts: ShadowForecast[]
  scores: ShadowScore[]
  skipped: SkippedShadow[]
  leaderboard: SportLeaderboard[]
  decisions: DecisionEntry[]
}

export function emptyLedger(now: string): ShadowLedger {
  return {
    schema: 'shadow-leaderboard/1',
    publication: 'shadow',
    publicSite: false,
    noindex: true,
    officialForecast: 'champion',
    promotion: 'manual-only',
    autoPromote: false,
    updatedAt: now,
    rules: {
      lock: 'A shadow forecast is written once per fixture, beside the champion lock, and only while the start is still ahead. It is never backfilled and never shown as the official forecast.',
      score: 'Champion and challenger are scored on the same fixtures, the ones with both a champion evaluation and a shadow forecast, using the same result.',
      gate:
        'The challenger is eligible only when at least ' +
        GATE_MIN_SAMPLE +
        ' paired shadow forecasts have resolved and its log loss is at least ' +
        GATE_LOG_LOSS_BAR.toFixed(2) +
        ' below the champion over all paired forecasts. Eligible means a person may review it. Promotion needs a recorded human sign-off and a manual change. Nothing is promoted automatically.',
    },
    forecasts: [],
    scores: [],
    skipped: [],
    leaderboard: [],
    decisions: [],
  }
}

export function assertShadowLedger(ledger: ShadowLedger): void {
  if (ledger.schema !== 'shadow-leaderboard/1') throw new Error('Unknown shadow ledger schema "' + String(ledger.schema) + '".')
  if (ledger.publication !== 'shadow' || ledger.publicSite !== false || ledger.noindex !== true) {
    throw new Error('Refusing a shadow ledger that is not marked shadow and noindex.')
  }
  if (ledger.autoPromote !== false || ledger.promotion !== 'manual-only') {
    throw new Error('The shadow ledger must keep promotion manual-only.')
  }
  for (const forecast of ledger.forecasts) {
    if (forecast.official !== false) throw new Error('A shadow forecast must not be marked official.')
    if (Date.parse(forecast.shadowLockedAt) >= Date.parse(forecast.startsAt)) {
      throw new Error('Shadow forecast ' + forecast.id + ' was written after the start.')
    }
  }
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000
}

export type ChallengerForecastFn = (input: {
  sport: Sport
  fixture: LiveTrack['fixtures'][number]
  prediction: LiveTrack['predictions'][number]
  startsOn: string
}) => { probabilities: { id: string; probability: number }[]; trainedBefore: string; trainN: number; homeUsed: boolean }

/**
 * Write shadow forecasts for champion locks whose start is still ahead.
 * Existing shadow forecasts are never changed.
 */
export function lockShadowForecasts(
  ledger: ShadowLedger,
  track: LiveTrack,
  now: string,
  forecast: ChallengerForecastFn,
  startsOnOf: (startsAt: string) => string,
): { locked: string[]; skipped: string[] } {
  const nowMs = Date.parse(now)
  if (Number.isNaN(nowMs)) throw new Error('The shadow run needs an ISO timestamp for now.')
  const locked: string[] = []
  const skipped: string[] = []
  const have = new Set(ledger.forecasts.map((row) => row.fixtureId))
  const noted = new Set(ledger.skipped.map((row) => row.fixtureId))
  const note = (fixture: LiveTrack['fixtures'][number], reason: SkippedShadow['reason']) => {
    if (noted.has(fixture.id)) return
    noted.add(fixture.id)
    ledger.skipped.push({ fixtureId: fixture.id, sport: fixture.sport, reason, notedAt: now })
    skipped.push(fixture.id)
  }
  for (const fixture of track.fixtures) {
    if (have.has(fixture.id)) continue
    if (fixture.status === 'void') continue
    const start = Date.parse(fixture.startsAt)
    const champion = track.predictions.find((prediction) => prediction.fixtureId === fixture.id)
    if (Number.isNaN(start) || start <= nowMs || fixture.status === 'completed') {
      // Started without a shadow forecast. Leave it out rather than backfill.
      if (champion) note(fixture, 'started-before-shadow')
      continue
    }
    if (!champion || champion.locked !== true) {
      continue
    }
    if (Date.parse(champion.lockedAt) > nowMs) continue
    try {
      const startsOn = startsOnOf(fixture.startsAt)
      const made = forecast({ sport: fixture.sport, fixture, prediction: champion, startsOn })
      const row: ShadowForecast = {
        id: 'shadow-' + fixture.id + '-' + CHALLENGER_IDS[fixture.sport],
        fixtureId: fixture.id,
        sport: fixture.sport,
        challengerId: CHALLENGER_IDS[fixture.sport],
        championPredictionId: champion.id,
        championModelId: champion.modelId,
        shadowLockedAt: now,
        championLockedAt: champion.lockedAt,
        startsAt: fixture.startsAt,
        official: false,
        trainedBefore: made.trainedBefore,
        trainN: made.trainN,
        homeUsed: made.homeUsed,
        probabilities: made.probabilities.map((outcome) => ({ id: outcome.id, probability: round6(outcome.probability) })),
      }
      ledger.forecasts.push(row)
      have.add(fixture.id)
      locked.push(row.id)
    } catch (error) {
      note(fixture, 'challenger-error')
      void error
    }
  }
  return { locked, skipped }
}

/** Score shadow forecasts whose fixture has a champion evaluation. A score is written once. */
export function scoreShadowForecasts(ledger: ShadowLedger, track: LiveTrack, now: string): string[] {
  const scored = new Set(ledger.scores.map((row) => row.fixtureId))
  const added: string[] = []
  for (const shadow of ledger.forecasts) {
    if (scored.has(shadow.fixtureId)) continue
    const fixture = track.fixtures.find((row) => row.id === shadow.fixtureId)
    if (!fixture || fixture.status === 'void') continue
    const evaluation = track.evaluations.find((row) => row.fixtureId === shadow.fixtureId)
    if (!evaluation) continue
    const championPrediction = track.predictions.find((row) => row.id === evaluation.predictionId)
    if (!championPrediction) continue
    const championScore = scoreOutcomes(championPrediction.probabilities, evaluation.actualId)
    const challengerScore = scoreOutcomes(shadow.probabilities, evaluation.actualId)
    if (!championScore || !challengerScore) continue
    ledger.scores.push({
      fixtureId: shadow.fixtureId,
      sport: shadow.sport,
      startsAt: shadow.startsAt,
      scoredAt: now,
      actualId: evaluation.actualId,
      resultId: evaluation.resultId,
      champion: {
        predictionId: championPrediction.id,
        modelId: championPrediction.modelId,
        probabilityOfActual: round6(championScore.probabilityOfActual),
        logLoss: round6(championScore.logLoss),
        brier: round6(championScore.brier),
      },
      challenger: {
        shadowId: shadow.id,
        probabilityOfActual: round6(challengerScore.probabilityOfActual),
        logLoss: round6(challengerScore.logLoss),
        brier: round6(challengerScore.brier),
      },
    })
    scored.add(shadow.fixtureId)
    added.push(shadow.fixtureId)
  }
  return added
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function orderedScores(scores: ShadowScore[]): ShadowScore[] {
  return [...scores].sort((left, right) => right.startsAt.localeCompare(left.startsAt) || right.fixtureId.localeCompare(left.fixtureId))
}

export function windowScores(scores: ShadowScore[]): WindowScore[] {
  const ordered = orderedScores(scores)
  const make = (window: WindowScore['window'], rows: ShadowScore[], complete: boolean): WindowScore => {
    const championLoss = mean(rows.map((row) => row.champion.logLoss))
    const challengerLoss = mean(rows.map((row) => row.challenger.logLoss))
    const championBrier = mean(rows.map((row) => row.champion.brier))
    const challengerBrier = mean(rows.map((row) => row.challenger.brier))
    return {
      window,
      n: rows.length,
      complete,
      champion: { logLoss: championLoss, brier: championBrier },
      challenger: { logLoss: challengerLoss, brier: challengerBrier },
      logLossGain: championLoss != null && challengerLoss != null ? championLoss - challengerLoss : null,
      brierGain: championBrier != null && challengerBrier != null ? championBrier - challengerBrier : null,
    }
  }
  return [
    make('all', ordered, ordered.length > 0),
    ...ROLLING_WINDOWS.map((size) => make(('last-' + size) as WindowScore['window'], ordered.slice(0, size), ordered.length >= size)),
  ]
}

function calibrationOf(scores: ShadowScore[], side: 'champion' | 'challenger', track: LiveTrack, ledger: ShadowLedger): CalibrationBucket[] {
  const rows: { probabilities: number[]; actualIndex: number }[] = []
  for (const score of scores) {
    const probabilities =
      side === 'champion'
        ? track.predictions.find((row) => row.id === score.champion.predictionId)?.probabilities
        : ledger.forecasts.find((row) => row.id === score.challenger.shadowId)?.probabilities
    if (!probabilities) continue
    const actualIndex = probabilities.findIndex((outcome) => outcome.id === score.actualId)
    if (actualIndex < 0) continue
    rows.push({ probabilities: probabilities.map((outcome) => outcome.probability), actualIndex })
  }
  return aggregateMetrics(rows).calibration
}

export function evaluateGate(sport: Sport, scores: ShadowScore[], previous: GateResult | null): GateResult {
  const all = windowScores(scores)[0]
  const n = all.n
  const gain = all.logLossGain
  let status: GateStatus
  let reason: string
  if (n < GATE_MIN_SAMPLE) {
    status = 'insufficient-sample'
    reason = n + ' of ' + GATE_MIN_SAMPLE + ' paired shadow forecasts have resolved. The gate waits for the minimum sample.'
  } else if (gain != null && gain >= GATE_LOG_LOSS_BAR) {
    status = 'eligible-awaiting-sign-off'
    reason =
      'Challenger log loss is ' +
      gain.toFixed(4) +
      ' below the champion over ' +
      n +
      ' paired forecasts, at or above the ' +
      GATE_LOG_LOSS_BAR.toFixed(2) +
      ' bar. Eligible for review only. Promotion needs a recorded human sign-off and a manual change.'
  } else {
    status = 'not-eligible'
    reason =
      'Challenger log loss is ' +
      (gain == null ? 'not available' : gain.toFixed(4) + ' ' + (gain >= 0 ? 'below' : 'above') + ' the champion') +
      ' over ' +
      n +
      ' paired forecasts, short of the ' +
      GATE_LOG_LOSS_BAR.toFixed(2) +
      ' bar.'
  }
  void previous
  return {
    sport,
    status,
    eligible: status === 'eligible-awaiting-sign-off',
    n,
    minSample: GATE_MIN_SAMPLE,
    bar: GATE_LOG_LOSS_BAR,
    championLogLoss: all.champion.logLoss,
    challengerLogLoss: all.challenger.logLoss,
    logLossGain: gain,
    reason,
    autoPromoted: false,
    promotion: 'manual-only',
    signOff: null,
  }
}

function latestSignOff(decisions: DecisionEntry[], sport: Sport): SignOff | null {
  const entries = decisions.filter((entry) => entry.sport === sport && entry.kind === 'sign-off')
  const last = entries[entries.length - 1]
  if (!last || !last.decision || !last.by) return null
  return { decision: last.decision, by: last.by, at: last.at, note: last.note }
}

/** Recompute the leaderboard and append a history entry when a gate status changes. */
export function refreshLeaderboard(ledger: ShadowLedger, track: LiveTrack, now: string): void {
  const boards: SportLeaderboard[] = []
  for (const sport of ['cricket', 'chess'] as const) {
    const scores = ledger.scores.filter((row) => row.sport === sport)
    const forecasts = ledger.forecasts.filter((row) => row.sport === sport)
    const previous = ledger.leaderboard.find((board) => board.sport === sport)?.gate ?? null
    const gate = evaluateGate(sport, scores, previous)
    gate.signOff = latestSignOff(ledger.decisions, sport)
    const history = ledger.decisions.filter((entry) => entry.sport === sport && entry.kind === 'gate-status')
    const lastStatus = history.length > 0 ? history[history.length - 1].to : null
    if (lastStatus !== gate.status) {
      ledger.decisions.push({
        at: now,
        sport,
        kind: 'gate-status',
        from: lastStatus ?? null,
        to: gate.status,
        n: gate.n,
        logLossGain: gate.logLossGain,
        note: gate.reason,
        promoted: false,
      })
    }
    const championId = track.models.find((model) => model.sport === sport && model.role === 'champion')?.id ?? ''
    boards.push({
      sport,
      championId,
      challengerId: CHALLENGER_IDS[sport],
      shadowLocked: forecasts.length,
      awaitingResult: forecasts.length - scores.length,
      skipped: ledger.skipped.filter((row) => row.sport === sport).length,
      windows: windowScores(scores),
      calibration: {
        bins: 'Favourite probability in tenths, with the share of favourites that won.',
        champion: calibrationOf(scores, 'champion', track, ledger),
        challenger: calibrationOf(scores, 'challenger', track, ledger),
      },
      gate,
    })
  }
  ledger.leaderboard = boards
  ledger.updatedAt = now
  ledger.autoPromote = false
  ledger.promotion = 'manual-only'
}

/**
 * Record a human sign-off. This never promotes: it only writes the decision to
 * the history. An approval is refused unless the gate says eligible.
 */
export function recordSignOff(
  ledger: ShadowLedger,
  input: { sport: Sport; decision: 'approve' | 'decline'; by: string; note: string; at: string },
): DecisionEntry {
  assertShadowLedger(ledger)
  if (!input.by.trim()) throw new Error('A sign-off needs the name of the person who made it.')
  if (!input.note.trim()) throw new Error('A sign-off needs a note.')
  const gate = ledger.leaderboard.find((board) => board.sport === input.sport)?.gate
  if (!gate) throw new Error('No leaderboard for ' + input.sport + '.')
  if (input.decision === 'approve' && !gate.eligible) {
    throw new Error('Refusing to approve: the ' + input.sport + ' challenger is ' + gate.status + '. ' + gate.reason)
  }
  const entry: DecisionEntry = {
    at: input.at,
    sport: input.sport,
    kind: 'sign-off',
    decision: input.decision,
    by: input.by.trim(),
    n: gate.n,
    logLossGain: gate.logLossGain,
    note:
      input.note.trim() +
      (input.decision === 'approve'
        ? ' Approved for promotion by a person. Not applied: the champion changes only by a separate manual edit, which must not alter a locked forecast.'
        : ''),
    promoted: false,
  }
  ledger.decisions.push(entry)
  gate.signOff = { decision: entry.decision!, by: entry.by!, at: entry.at, note: entry.note }
  return entry
}
