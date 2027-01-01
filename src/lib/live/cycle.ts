import { studyPeople, toStudyResults } from '../backtests/dataset'
import type { BacktestRecord } from '../backtests/types'
import { method030ForecastContext } from '../predictions/backtest'
import { forecastFixture } from '../predictions/forecast'
import type { WalkMatchContext } from '../predictions/method030'
import { aggregateMetrics, scoreOutcomes } from '../predictions/metrics'
import {
  DEFAULT_TUNE_GRID,
  nextVersionLabel,
  promotionAllowed,
  retuneParameters,
  withCandidate,
  type TuneCandidate,
  type TuneResult,
} from '../predictions/tune'
import type { EnginePerson, EngineResult, ScoringConfig } from '../scoring/types'
import { assertPrivateTrack } from './store'
import type { CycleReport, LiveEvaluation, LiveFixture, LiveModel, LivePrediction, LiveTrack, LockedRow, ModelScore } from './types'
import { ukDay } from '../format'
import { sameChessPlayer } from './lichess'
import { isGlickoChampion } from './champions'
import { buildGlickoPrediction, type GlickoLockState } from './glicko-lock'

type Sport = 'cricket' | 'chess'

export type CycleInput = {
  track: LiveTrack
  now: string
  cricketResults: BacktestRecord[]
  chessResults: BacktestRecord[]
  incomingFixtures: LiveFixture[]
  cricketConfig: ScoringConfig
  chessConfig: ScoringConfig
  /** Tests pass a stub. The daily job uses the published 27-point grid. */
  /** `false` locks and evaluates without searching the grid. The daily job runs that pass first, then a second pass that retunes. */
  retune?:
    | false
    | ((input: { sport: Sport; config: ScoringConfig; people: EnginePerson[]; results: EngineResult[] }) => TuneResult)
  onRetuneProgress?: (message: string) => void
  /** Required when a live champion locks with Glicko-2. */
  glicko?: GlickoLockState
}

export function runLiveCycle(input: CycleInput): { track: LiveTrack; report: CycleReport } {
  const track = structuredClone(input.track)
  assertPrivateTrack(track)
  const nowMs = Date.parse(input.now)
  if (Number.isNaN(nowMs)) throw new Error('The live cycle needs an ISO timestamp for now.')
  const fixturesAdded: string[] = []
  const fixtureConflicts: string[] = []
  for (const fixture of input.incomingFixtures) {
    const outcome = mergeFixture(track, fixture)
    if (outcome === 'added') fixturesAdded.push(fixture.id)
    if (outcome === 'conflict') fixtureConflicts.push(fixture.id)
  }
  ensureChampion(track, 'cricket', input.cricketConfig, input.now)
  ensureChampion(track, 'chess', input.chessConfig, input.now)

  const results = { cricket: input.cricketResults, chess: input.chessResults }
  const locked: LockedRow[] = []
  const missed: string[] = []
  lockOpenFixtures(track, input.now, nowMs, results, locked, missed, input.glicko)

  const evaluated: string[] = []
  const ambiguousResults: string[] = []
  evaluateSettled(track, input.now, results, evaluated, ambiguousResults)

  const retune: CycleReport['retune'] = []
  for (const sport of ['cricket', 'chess'] as const) {
    retune.push(promoteSport(track, sport, results[sport], input.now, input.retune, input.onRetuneProgress))
  }
  lockOpenFixtures(track, input.now, nowMs, results, locked, missed, input.glicko)

  track.scoreboard = scoreboard(track)
  track.updatedAt = input.now
  track.publicSite = false
  track.noindex = true
  assertPrivateTrack(track)
  return {
    track,
    report: {
      at: input.now,
      fixturesAdded,
      fixtureConflicts,
      locked,
      missed,
      evaluated,
      ambiguousResults,
      retune,
      scoreboard: track.scoreboard,
    },
  }
}

function mergeFixture(track: LiveTrack, fixture: LiveFixture): 'added' | 'updated' | 'conflict' | 'same' {
  const index = track.fixtures.findIndex((row) => row.id === fixture.id)
  if (index < 0) {
    track.fixtures.push(structuredClone(fixture))
    return 'added'
  }
  const existing = track.fixtures[index]
  const locked = track.predictions.some((prediction) => prediction.fixtureId === fixture.id)
  if (locked && identityChanged(existing, fixture)) return 'conflict'
  track.fixtures[index] = {
    ...existing,
    name: fixture.name,
    eventName: fixture.eventName,
    sourceUrl: fixture.sourceUrl,
    checkedOn: fixture.checkedOn,
    credit: fixture.credit,
    venue: fixture.venue,
    city: fixture.city,
    eventTier: fixture.eventTier,
    ...(locked
      ? {}
      : {
          startsAt: fixture.startsAt,
          entrants: fixture.entrants,
          cricketFormat: fixture.cricketFormat,
          timeControl: fixture.timeControl,
          homeId: fixture.homeId,
          sport: fixture.sport,
          externalId: fixture.externalId,
        }),
  }
  return identityChanged(existing, fixture) ? 'updated' : 'same'
}

function identityChanged(left: LiveFixture, right: LiveFixture): boolean {
  return (
    left.sport !== right.sport ||
    left.startsAt !== right.startsAt ||
    left.homeId !== right.homeId ||
    left.cricketFormat !== right.cricketFormat ||
    left.timeControl !== right.timeControl ||
    left.externalId !== right.externalId ||
    entrantKey(left) !== entrantKey(right)
  )
}

function entrantKey(fixture: LiveFixture): string {
  return fixture.entrants
    .map((entrant) => `${entrant.side}:${entrant.personId}`)
    .sort()
    .join('|')
}

function ensureChampion(track: LiveTrack, sport: Sport, config: ScoringConfig, now: string): LiveModel {
  const champion = track.models.find((model) => model.sport === sport && model.role === 'champion')
  if (champion) return champion
  const created: LiveModel = {
    id: `${sport}-${config.version}`,
    sport,
    versionLabel: config.version,
    role: 'champion',
    parameters: structuredClone(config),
    promotedAt: now,
    heldOut: null,
    notes: 'Starting forecast. Parameters are the published draft. A later version is added only if held-out log loss improves by at least 0.01.',
  }
  track.models.push(created)
  return created
}

function lockOpenFixtures(
  track: LiveTrack,
  now: string,
  nowMs: number,
  results: Record<Sport, BacktestRecord[]>,
  locked: LockedRow[],
  missed: string[],
  glicko?: GlickoLockState,
): void {
  for (const fixture of track.fixtures) {
    if (fixture.status === 'void' || fixture.status === 'completed') continue
    const champion = track.models.find((model) => model.sport === fixture.sport && model.role === 'champion')
    if (!champion) continue
    // A fixture that already has a locked forecast keeps that row. A later
    // champion writes only fixtures that have never been locked.
    if (track.predictions.some((prediction) => prediction.fixtureId === fixture.id)) continue
    const start = Date.parse(fixture.startsAt)
    if (Number.isNaN(start) || start <= nowMs) {
      if (!fixture.lockMissed) {
        fixture.lockMissed = true
        missed.push(fixture.id)
      }
      continue
    }
    const prediction = isGlickoChampion(champion)
      ? buildGlickoPrediction(fixture, champion, requireGlicko(glicko, fixture.sport), now)
      : buildPrediction(fixture, champion, results[fixture.sport], now)
    track.predictions.push(prediction)
    locked.push({
      id: prediction.id,
      fixtureId: fixture.id,
      sport: fixture.sport,
      name: fixture.name,
      startsAt: fixture.startsAt,
      modelId: champion.id,
      modelVersion: champion.versionLabel,
      outcomes: prediction.probabilities,
    })
  }
}

function requireGlicko(state: GlickoLockState | undefined, sport: Sport): GlickoLockState {
  if (!state) throw new Error(`Glicko-2 ${sport} champion cannot lock without saved Glicko-2 state.`)
  return state
}

function buildPrediction(fixture: LiveFixture, model: LiveModel, records: BacktestRecord[], now: string): LivePrediction {
  const engineResults = toStudyResults(records)
  const people = peopleFor(engineResults, fixture)
  const sideA = fixture.entrants.find((entrant) => entrant.side === 'a') ?? fixture.entrants[0]
  const sideB = fixture.entrants.find((entrant) => entrant.side === 'b') ?? fixture.entrants[1]
  const startsOn = (ukDay(fixture.startsAt) ?? fixture.startsAt.slice(0, 10))
  const matchContext = new Map<string, WalkMatchContext>()
  if (sideA && sideB) {
    matchContext.set(fixture.id, {
      homeId: fixture.homeId,
      whiteId: fixture.sport === 'chess' ? sideA.personId : null,
    })
  }
  const context =
    sideA && sideB
      ? method030ForecastContext({
          config: model.parameters,
          people,
          results: engineResults,
          startsOn,
          eventId: fixture.id,
          sideA: sideA.personId,
          sideB: sideB.personId,
          matchContext,
        })
      : undefined
  const forecast = forecastFixture({
    config: model.parameters,
    people,
    results: engineResults,
    startsOn,
    shape: 'head-to-head',
    entrants: fixture.entrants,
    timeControl: fixture.timeControl ?? null,
    context,
  })
  return {
    id: `pred-${fixture.id}-${model.id}`,
    fixtureId: fixture.id,
    sport: fixture.sport,
    modelId: model.id,
    modelVersion: model.versionLabel,
    locked: true,
    lockedAt: now,
    startsAt: fixture.startsAt,
    probabilities: forecast.outcomes.map((outcome) => ({
      id: outcome.id,
      probability: Math.round(outcome.probability * 1_000_000) / 1_000_000,
    })),
    predictedScore: forecast.predictedScore,
    ratingsUsed: forecast.ratings,
    replay: false,
  }
}

function peopleFor(results: EngineResult[], fixture: LiveFixture): EnginePerson[] {
  const ids = new Set<string>()
  for (const result of results) {
    ids.add(result.personId)
    if (result.opponentId) ids.add(result.opponentId)
  }
  for (const entrant of fixture.entrants) ids.add(entrant.personId)
  return [...ids].sort().map((id) => ({ id, status: 'active' as const }))
}

function evaluateSettled(
  track: LiveTrack,
  now: string,
  results: Record<Sport, BacktestRecord[]>,
  evaluated: string[],
  ambiguous: string[],
): void {
  for (const prediction of track.predictions) {
    if (track.evaluations.some((evaluation) => evaluation.predictionId === prediction.id)) continue
    const fixture = track.fixtures.find((row) => row.id === prediction.fixtureId)
    if (!fixture || fixture.status === 'void') continue
    const found = findResult(fixture, results[fixture.sport])
    if (found.kind === 'none') continue
    if (found.kind === 'ambiguous') {
      ambiguous.push(fixture.id)
      continue
    }
    const actualId = actualIdFor(fixture, found.record)
    if (!actualId) continue
    const scored = scoreOutcomes(prediction.probabilities, actualId)
    if (!scored) continue
    const evaluation: LiveEvaluation = {
      id: `eval-${prediction.id}`,
      predictionId: prediction.id,
      fixtureId: fixture.id,
      modelId: prediction.modelId,
      modelVersion: prediction.modelVersion,
      sport: fixture.sport,
      evaluatedAt: now,
      actualId,
      brier: round6(scored.brier),
      logLoss: round6(scored.logLoss),
      correct: scored.correct,
      probabilityOfActual: round6(scored.probabilityOfActual),
      favouriteId: scored.favouriteId,
      favouriteProbability: round6(scored.favouriteProbability),
      bucket: scored.bucket,
      resultId: found.record.id,
    }
    track.evaluations.push(evaluation)
    fixture.resultId = found.record.id
    fixture.status = 'completed'
    evaluated.push(evaluation.id)
  }
}

function findResult(
  fixture: LiveFixture,
  records: BacktestRecord[],
): { kind: 'none' } | { kind: 'ambiguous' } | { kind: 'one'; record: BacktestRecord } {
  if (fixture.externalId) {
    const externalId = fixture.externalId
    const byId = records.find((record) => record.scoreable && (record.matchId === externalId || record.id === `lichess-${externalId}`))
    if (byId) return { kind: 'one', record: byId }
  }
  const date = (ukDay(fixture.startsAt) ?? fixture.startsAt.slice(0, 10))
  const teams = new Set(fixture.entrants.map((entrant) => entrant.personId))
  const hits = records.filter((record) => {
    if (!record.scoreable || !record.outcome) return false
    if (record.eventDate !== date) return false
    if (fixture.sport === 'cricket' && record.cricketFormat !== fixture.cricketFormat) return false
    if (fixture.sport === 'chess') {
      const white = fixture.entrants.find((entrant) => entrant.side === 'a')?.personId
      const black = fixture.entrants.find((entrant) => entrant.side === 'b')?.personId
      return Boolean(white && black && sameChessPlayer(record.personId, white) && sameChessPlayer(record.opponentId, black))
    }
    return teams.has(record.personId) && teams.has(record.opponentId)
  })
  if (hits.length === 1) return { kind: 'one', record: hits[0] }
  if (hits.length > 1) {
    const venue = (fixture.venue ?? '').toLowerCase()
    const narrowed = venue ? hits.filter((record) => (record.venue ?? '').toLowerCase().includes(venue) || venue.includes((record.venue ?? '').toLowerCase())) : []
    if (narrowed.length === 1) return { kind: 'one', record: narrowed[0] }
    return { kind: 'ambiguous' }
  }
  return { kind: 'none' }
}

function actualIdFor(fixture: LiveFixture, record: BacktestRecord): string | null {
  if (fixture.sport === 'chess') {
    const white = fixture.entrants.find((entrant) => entrant.side === 'a')?.personId
    const black = fixture.entrants.find((entrant) => entrant.side === 'b')?.personId
    if (record.outcome === 'win') return white && sameChessPlayer(record.personId, white) ? white : record.personId
    if (record.outcome === 'loss') return black && sameChessPlayer(record.opponentId ?? '', black) ? black : record.opponentId
    if (record.outcome === 'draw') return 'draw'
    return null
  }
  if (record.outcome === 'win') return record.personId
  if (record.outcome === 'loss') return record.opponentId
  return null
}

function promoteSport(
  track: LiveTrack,
  sport: Sport,
  records: BacktestRecord[],
  now: string,
  retune: CycleInput['retune'],
  onProgress: CycleInput['onRetuneProgress'],
): CycleReport['retune'][number] {
  const champion = track.models.find((model) => model.sport === sport && model.role === 'champion')
  if (!champion) return { sport, promoted: false, versionLabel: '', gain: null, summary: `${sport}: no champion.` }
  if (retune === false) {
    return { sport, promoted: false, versionLabel: champion.versionLabel, gain: null, summary: `${sport}: retune deferred.` }
  }
  if (isGlickoChampion(champion)) {
    return {
      sport,
      promoted: false,
      versionLabel: champion.versionLabel,
      gain: null,
      summary: `${sport}: Glicko-2 champion is not retuned on the Elo K / half-life grid.`,
    }
  }
  const engineResults = toStudyResults(records)
  const people = studyPeople(records)
  const tuned =
    retune?.({ sport, config: champion.parameters, people, results: engineResults }) ??
    retuneParameters({
      config: champion.parameters,
      people,
      results: engineResults,
      grid: DEFAULT_TUNE_GRID,
      onProgress: ({ index, total, candidate }) => {
        onProgress?.(
          `${sport}: retune ${index + 1}/${total} K ${candidate.kFactor}, half-life ${candidate.decayHalfLifeMonths}, recent ${candidate.recentWeightFactor}`,
        )
      },
    })
  const gain =
    tuned.current.heldOut.logLoss == null || tuned.best.heldOut.logLoss == null
      ? null
      : tuned.current.heldOut.logLoss - tuned.best.heldOut.logLoss
  const allowed = promotionAllowed({
    improved: tuned.improved,
    heldOutCount: tuned.best.heldOut.counted,
    gain: gain ?? 0,
  })
  // The stored held-out is the published champion figure. A grid that does not
  // promote must leave it alone. The fresh loss is only for this decision.
  if (!allowed) {
    const reason =
      gain == null
        ? 'had no held-out log loss'
        : !tuned.improved
          ? 'was not beaten'
          : `moved by ${gain.toFixed(4)}, inside the 0.01 bar`
    return {
      sport,
      promoted: false,
      versionLabel: champion.versionLabel,
      gain,
      summary: `${sport}: kept ${champion.versionLabel}. Held-out log loss ${formatLoss(tuned.current.heldOut.logLoss)} ${reason}.`,
    }
  }
  const label = nextVersionLabel(champion.versionLabel)
  const id = `${sport}-${label}`
  if (track.models.some((model) => model.id === id)) {
    return { sport, promoted: false, versionLabel: champion.versionLabel, gain, summary: `${sport}: ${label} already exists.` }
  }
  champion.role = 'retired'
  track.models.push({
    id,
    sport,
    versionLabel: label,
    role: 'champion',
    parameters: withCandidate(champion.parameters, tuned.best.candidate),
    promotedAt: now,
    heldOut: heldOutSnapshot(tuned.best.heldOut, tuned.best.candidate, gain, tuned.current.candidate),
    notes: `Promoted because held-out log loss ${formatLoss(tuned.best.heldOut.logLoss)} beat ${formatLoss(tuned.current.heldOut.logLoss)}. K ${tuned.best.candidate.kFactor}, half-life ${tuned.best.candidate.decayHalfLifeMonths}, recent ${tuned.best.candidate.recentWeightFactor}. Locked predictions were not edited.`,
  })
  onProgress?.(`${sport}: promoted ${label}`)
  return {
    sport,
    promoted: true,
    versionLabel: label,
    gain,
    summary: `${sport}: promoted ${label}. Held-out log loss ${formatLoss(tuned.best.heldOut.logLoss)} from ${formatLoss(tuned.current.heldOut.logLoss)}.`,
  }
}

function heldOutSnapshot(
  metrics: { counted: number; accuracy: number | null; brier: number | null; logLoss: number | null },
  candidate: TuneCandidate,
  gain: number | null,
  comparedWith: TuneCandidate,
): LiveModel['heldOut'] {
  return {
    counted: metrics.counted,
    accuracy: metrics.accuracy,
    brier: metrics.brier,
    logLoss: metrics.logLoss,
    gain,
    candidate,
    comparedWith,
  }
}

/**
 * Retire the chess champion and install the approved challenger.
 * Prediction rows are not edited. Cricket models are not edited.
 * The caller decides promotion with `promotionAllowed` on a held-out log-loss gain.
 */
export function applyChessPromotion(
  track: LiveTrack,
  input: {
    now: string
    parameters: ScoringConfig
    heldOut: LiveModel['heldOut']
    notes: string
    versionLabel?: string
  },
): LiveTrack {
  const next = structuredClone(track)
  assertPrivateTrack(next)
  const champion = next.models.find((model) => model.sport === 'chess' && model.role === 'champion')
  if (!champion) throw new Error('Chess has no champion to retire.')
  const label = input.versionLabel ?? input.parameters.version
  const id = `chess-${label}`
  if (next.models.some((model) => model.id === id)) throw new Error(`${id} already exists.`)
  const cricket = next.models.find((model) => model.sport === 'cricket' && model.role === 'champion')
  const cricketId = cricket?.id
  const cricketLabel = cricket?.versionLabel
  champion.role = 'retired'
  next.models.push({
    id,
    sport: 'chess',
    versionLabel: label,
    role: 'champion',
    parameters: input.parameters,
    promotedAt: input.now,
    heldOut: input.heldOut,
    notes: input.notes,
  })
  if (cricketId) {
    const still = next.models.find((model) => model.id === cricketId)
    if (!still || still.role !== 'champion' || still.versionLabel !== cricketLabel) {
      throw new Error('Chess promotion changed the cricket champion.')
    }
  }
  next.scoreboard = scoreboard(next)
  next.updatedAt = input.now
  next.publicSite = false
  next.noindex = true
  assertPrivateTrack(next)
  return next
}

export function scoreboard(track: LiveTrack): ModelScore[] {
  return track.models.map((model) => {
    const rows = track.evaluations.filter((evaluation) => evaluation.modelId === model.id)
    const scored = rows.flatMap((evaluation) => {
      const prediction = track.predictions.find((row) => row.id === evaluation.predictionId)
      if (!prediction) return []
      const actualIndex = prediction.probabilities.findIndex((outcome) => outcome.id === evaluation.actualId)
      if (actualIndex < 0) return []
      return [{ probabilities: prediction.probabilities.map((outcome) => outcome.probability), actualIndex }]
    })
    const metrics = aggregateMetrics(scored)
    return {
      modelId: model.id,
      versionLabel: model.versionLabel,
      sport: model.sport,
      role: model.role,
      n: metrics.counted,
      accuracy: metrics.accuracy,
      brier: metrics.brier,
      logLoss: metrics.logLoss,
      calibration: metrics.calibration,
    }
  })
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000
}

function formatLoss(value: number | null): string {
  return value == null ? 'n/a' : value.toFixed(4)
}
