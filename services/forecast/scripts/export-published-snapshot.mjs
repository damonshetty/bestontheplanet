/**
 * Writes services/forecast/snapshot/public.json from the locked track the site
 * already publishes (data/live/track.json) and the walk-forward summary in
 * data/backtests/report.json. Probabilities are copied. Prices are not.
 *
 * Run from the repo root:
 *   node services/forecast/scripts/export-published-snapshot.mjs
 */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const DISCLAIMER = 'For demonstration only, not betting advice. 18+ if you gamble'
const DISCLAIMER_URL = 'https://www.begambleaware.org/'

function stableId(key) {
  const hash = createHash('sha256').update(`botp-public-forecast:${key}`).digest()
  hash[6] = (hash[6] & 0x0f) | 0x50
  hash[8] = (hash[8] & 0x3f) | 0x80
  const hex = (index) => hash[index].toString(16).padStart(2, '0')
  return `${hex(3)}${hex(2)}${hex(1)}${hex(0)}-${hex(5)}${hex(4)}-${hex(7)}${hex(6)}-${hex(8)}${hex(9)}-${[10, 11, 12, 13, 14, 15].map(hex).join('')}`
}

function read(relative) {
  return JSON.parse(readFileSync(path.join(root, relative), 'utf8'))
}

const track = read('data/live/track.json')
const report = read('data/backtests/report.json')
const fixtures = new Map(track.fixtures.map((fixture) => [fixture.id, fixture]))
const evaluations = new Map(track.evaluations.map((evaluation) => [evaluation.predictionId, evaluation]))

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
      id: stableId(prediction.id),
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

function row(entry) {
  const { sortFixture: _sort, ...rest } = entry
  for (const key of Object.keys(rest)) {
    if (rest[key] === null) delete rest[key]
  }
  return rest
}

const cricket = track.scoreboard.find((row) => row.sport === 'cricket' && row.n > 0)
if (!cricket) throw new Error('the track has no scored cricket row')

const buckets = (cricket.calibration ?? [])
  .filter((bucket) => bucket.count > 0)
  .map((bucket) => {
    const copy = {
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

const snapshot = {
  schema: 'public-forecast-snapshot/1',
  generatedAt: track.updatedAt,
  asOf: track.updatedAt,
  publication: 'locked-cricket-track',
  containsBookmakerOdds: false,
  sourceNote:
    'These rows are the locked cricket forecasts the site publishes on the forecasts page. Each probability was stored before the start. Scored rows keep Brier and log loss. This file stores model probabilities only. Nothing here is a recommendation.',
  disclaimer: DISCLAIMER,
  disclaimerUrl: DISCLAIMER_URL,
  modelCard: {
    name: 'cricket-0.2.0-draft',
    version: '0.2.0-draft',
    role: 'champion',
    summary:
      'The locked rows use cricket-0.2.0-draft, the champion stored on the track. Each row is a probability written down before the start. A scored row keeps Brier and log loss. Chess has a champion and no locked game in this file. The site walk-forward numbers are a separate published backtest. Nothing here is a recommendation.',
  },
  upcoming: locked.map(row),
  trackRecord: locked.filter((entry) => entry.status === 'scored').map(row),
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

const destination = path.join(root, 'services/forecast/snapshot/public.json')
writeFileSync(destination, `${JSON.stringify(snapshot, null, 2)}\n`)
console.log(`Wrote ${snapshot.upcoming.length} locked and ${snapshot.trackRecord.length} scored forecasts to ${destination}.`)
