import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

/**
 * The forecast service snapshot (services/forecast/snapshot/public.json) copied
 * from the locked track. Probabilities only. The wording matches the public copy.
 */

export const PUBLIC_DISCLAIMER = 'For demonstration only, not betting advice. 18+ if you gamble'
export const PUBLIC_DISCLAIMER_URL = 'https://www.begambleaware.org/'

const BANNED = [
  'bookmaker',
  'decimalodds',
  'decimal odds',
  'value bet',
  'value-bet',
  'best bet',
  'affiliate',
  'accumulator',
  'wager',
  'untrustedsource',
  'system prompt',
  'forecast-policy-canary-9c2e',
]

type TrackFile = {
  updatedAt: string
  fixtures: {
    id: string
    name: string
    cricketFormat?: string | null
    venue?: string | null
    city?: string | null
    entrants: { personId: string; side: string }[]
  }[]
  predictions: {
    id: string
    fixtureId: string
    sport: string
    modelId: string
    modelVersion: string
    locked: boolean
    lockedAt: string
    startsAt: string
    probabilities: { id: string; probability: number }[]
  }[]
  evaluations: {
    predictionId: string
    actualId: string
    brier: number
    logLoss: number
    correct: boolean
  }[]
  models: { id: string; sport: string; versionLabel: string; role: string }[]
  scoreboard: {
    modelId: string
    sport: string
    n: number
    accuracy: number | null
    brier: number | null
    logLoss: number | null
    calibration?: {
      label: string
      lower: number
      upper: number
      count: number
      meanPredicted?: number | null
      observed?: number | null
    }[]
  }[]
}

type ReportSport = {
  sport: string
  methodology: string
  publication: string
  sample: { sourceIndexUrl: string; licence: string }
  engine: {
    name: string
    counted: number
    accuracy: number | null
    brier: number | null
    logLoss: number | null
    note?: string
  }
  calibration?: {
    label: string
    lower: number
    upper: number
    count: number
    meanPredicted?: number | null
    observed?: number | null
  }[]
}

export type PublishedSnapshot = {
  schema: string
  generatedAt: string
  asOf: string
  publication: string
  containsBookmakerOdds: false
  sourceNote: string
  disclaimer: string
  disclaimerUrl: string
  modelCard: { name: string; version: string; role: string; summary: string }
  upcoming: Record<string, unknown>[]
  trackRecord: Record<string, unknown>[]
  calibration: Record<string, unknown>[]
  siteBacktest: Record<string, unknown>[]
}

export function stableForecastId(key: string): string {
  const hash = createHash('sha256').update(`botp-public-forecast:${key}`).digest()
  hash[6] = (hash[6]! & 0x0f) | 0x50
  hash[8] = (hash[8]! & 0x3f) | 0x80
  const hex = (index: number) => hash[index]!.toString(16).padStart(2, '0')
  return `${hex(3)}${hex(2)}${hex(1)}${hex(0)}-${hex(5)}${hex(4)}-${hex(7)}${hex(6)}-${hex(8)}${hex(9)}-${[10, 11, 12, 13, 14, 15].map(hex).join('')}`
}

export function assertPublicSnapshot(snapshot: PublishedSnapshot): void {
  if (snapshot.disclaimer !== PUBLIC_DISCLAIMER || snapshot.disclaimerUrl !== PUBLIC_DISCLAIMER_URL) {
    throw new Error('The snapshot disclaimer does not match the public copy.')
  }
  if (snapshot.containsBookmakerOdds !== false) {
    throw new Error('The public snapshot must not contain prices.')
  }
  const body = structuredClone(snapshot) as { containsBookmakerOdds?: boolean }
  delete body.containsBookmakerOdds
  const folded = JSON.stringify(body).toLowerCase()
  const banned = BANNED.find((fragment) => folded.includes(fragment))
  if (banned) throw new Error(`The public snapshot contains banned wording (${banned}).`)
}

export function buildPublishedSnapshot(root: string): PublishedSnapshot {
  const track = JSON.parse(readFileSync(path.join(root, 'data/live/track.json'), 'utf8')) as TrackFile
  const report = JSON.parse(readFileSync(path.join(root, 'data/backtests/report.json'), 'utf8')) as ReportSport[]
  const fixtures = new Map(track.fixtures.map((fixture) => [fixture.id, fixture]))
  const evaluations = new Map(track.evaluations.map((evaluation) => [evaluation.predictionId, evaluation]))
  const champion = track.models.find((model) => model.sport === 'cricket' && model.role === 'champion')
  const version = champion?.versionLabel ?? '0.2.0-draft'
  const name = champion?.id ?? `cricket-${version}`

  const locked = track.predictions
    .filter((prediction) => prediction.locked)
    .map((prediction) => {
      const fixture = fixtures.get(prediction.fixtureId)
      if (!fixture) throw new Error(`no fixture for ${prediction.id}`)
      const sides = Object.fromEntries(fixture.entrants.map((entrant) => [entrant.side, entrant.personId]))
      if (!sides.a || !sides.b) throw new Error(`fixture ${fixture.id} needs side a and side b`)
      const evaluation = evaluations.get(prediction.id) ?? null
      const sum = prediction.probabilities.reduce((total, outcome) => total + outcome.probability, 0)
      if (Math.abs(sum - 1) > 1e-6) throw new Error(`${prediction.id} probabilities do not sum to 1`)
      return {
        id: stableForecastId(prediction.id),
        matchId: prediction.id,
        sport: prediction.sport,
        startsAt: prediction.startsAt,
        lockedAt: prediction.lockedAt,
        status: evaluation ? 'scored' : 'locked',
        modelName: prediction.modelId,
        modelVersion: prediction.modelVersion,
        fixture: fixture.name,
        format: fixture.cricketFormat ?? null,
        venue: [fixture.venue, fixture.city].filter(Boolean).join(', ') || null,
        sideA: sides.a,
        sideB: sides.b,
        outcomes: prediction.probabilities.map((outcome) => ({ id: outcome.id, probability: outcome.probability })),
        actual: evaluation?.actualId ?? null,
        brier: evaluation?.brier ?? null,
        logLoss: evaluation?.logLoss ?? null,
        correct: evaluation?.correct ?? null,
        sortFixture: fixture.name,
      }
    })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.sortFixture.localeCompare(b.sortFixture) || a.matchId.localeCompare(b.matchId))

  const cricket = track.scoreboard.find((row) => row.sport === 'cricket' && row.n > 0)
  if (!cricket) throw new Error('the track has no scored cricket row')

  const buckets = (cricket.calibration ?? [])
    .filter((bucket) => bucket.count > 0)
    .map((bucket) => {
      const copy: Record<string, unknown> = {
        label: bucket.label,
        lower: bucket.lower,
        upper: bucket.upper,
        count: bucket.count,
      }
      if (typeof bucket.meanPredicted === 'number') copy.meanPredicted = bucket.meanPredicted
      if (typeof bucket.observed === 'number') copy.observed = bucket.observed
      return copy
    })

  const siteBacktest = report.map((sport) => ({
    sport: sport.sport,
    methodology: sport.methodology,
    publication: sport.publication,
    sourceUrl: sport.sample.sourceIndexUrl,
    licence: sport.sample.licence,
    engineName: sport.engine.name,
    counted: sport.engine.counted,
    accuracy: sport.engine.accuracy,
    brier: sport.engine.brier,
    logLoss: sport.engine.logLoss,
    note: sport.engine.note ?? '',
    calibration: (sport.calibration ?? [])
      .filter((bucket) => bucket.count > 0)
      .map((bucket) => ({
        label: bucket.label,
        lower: bucket.lower,
        upper: bucket.upper,
        count: bucket.count,
        ...(typeof bucket.meanPredicted === 'number' ? { meanPredicted: bucket.meanPredicted } : {}),
        ...(typeof bucket.observed === 'number' ? { observed: bucket.observed } : {}),
      })),
  }))

  const snapshot: PublishedSnapshot = {
    schema: 'public-forecast-snapshot/1',
    generatedAt: track.updatedAt,
    asOf: track.updatedAt,
    publication: 'locked-cricket-track',
    containsBookmakerOdds: false,
    sourceNote:
      'These rows are the locked cricket forecasts the site publishes on the forecasts page. Each probability was stored before the start. Scored rows keep Brier and log loss. This file stores model probabilities only. Nothing here is a recommendation.',
    disclaimer: PUBLIC_DISCLAIMER,
    disclaimerUrl: PUBLIC_DISCLAIMER_URL,
    modelCard: {
      name,
      version,
      role: 'champion',
      summary: `The live champion is ${name}. Each locked row keeps the model that wrote it, and a probability written down before the start. A scored row keeps Brier and log loss. Chess has a champion and no locked game in this file. The site walk-forward numbers are a separate published backtest. Nothing here is a recommendation.`,
    },
    upcoming: locked.map(publicRow),
    trackRecord: locked.filter((entry) => entry.status === 'scored').map(publicRow),
    calibration: [
      {
        sport: 'cricket',
        modelName: cricket.modelId,
        counted: cricket.n,
        accuracy: cricket.accuracy,
        brier: cricket.brier,
        logLoss: cricket.logLoss,
        buckets,
      },
    ],
    siteBacktest,
  }
  assertPublicSnapshot(snapshot)
  return snapshot
}

export function writePublishedSnapshot(root: string): PublishedSnapshot {
  const snapshot = buildPublishedSnapshot(root)
  const destination = path.join(root, 'services/forecast/snapshot/public.json')
  writeFileSync(destination, `${JSON.stringify(snapshot, null, 2)}\n`)
  return snapshot
}

function publicRow(entry: {
  sortFixture: string
  format: string | null
  venue: string | null
  actual: string | null
  brier: number | null
  logLoss: number | null
  correct: boolean | null
  [key: string]: unknown
}): Record<string, unknown> {
  const row: Record<string, unknown> = {
    id: entry.id,
    matchId: entry.matchId,
    sport: entry.sport,
    startsAt: entry.startsAt,
    lockedAt: entry.lockedAt,
    status: entry.status,
    modelName: entry.modelName,
    modelVersion: entry.modelVersion,
    fixture: entry.fixture,
  }
  if (entry.format) row.format = entry.format
  if (entry.venue) row.venue = entry.venue
  row.sideA = entry.sideA
  row.sideB = entry.sideB
  row.outcomes = entry.outcomes
  if (entry.actual != null) row.actual = entry.actual
  if (entry.brier != null) row.brier = entry.brier
  if (entry.logLoss != null) row.logLoss = entry.logLoss
  if (entry.correct != null) row.correct = entry.correct
  return row
}
