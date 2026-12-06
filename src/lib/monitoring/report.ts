import { readFileSync } from 'node:fs'
import path from 'node:path'

import type { CalibrationBucket } from '../predictions/metrics'
import { aggregateMetrics, logLoss, multiclassBrier } from '../predictions/metrics'
import { FORECAST_DISCLAIMER, BEGAMBLEAWARE_URL } from '../forecasts/public'
import {
  BRIER_ALERT_MARGIN,
  NUMERIC_BINS,
  PSI_ALERT_AT,
  PSI_MINIMUM_EACH_WINDOW,
  PSI_RECENT_MINIMUM,
  PSI_SHARE_FLOOR,
  PSI_STABLE_BELOW,
  RECENT_DAYS,
  ROLLING_WINDOWS,
  brierWorseThanBaseline,
  categoricalBinCounts,
  inclusiveStart,
  numericBinCounts,
  populationStability,
  psiBand,
  psiShouldAlert,
  rollingMean,
  type PsiBand,
  type PsiSport,
} from './metrics'

/**
 * Builds the public calibration monitor from files already in the repo.
 * Resolved scores are recomputed from locked probabilities and the actual outcome.
 * Backtest calibration is copied from the published walk-forward and labelled as a backtest.
 * Nothing here invents a match.
 */

export const MONITOR_SCHEMA = 'calibration-monitor/1' as const

const TRACK_FILE = 'data/live/track.json'
const REPORT_FILE = 'data/backtests/report.json'
const CRICKET_FILE = 'data/backtests/cricket.json'
const CHESS_FILE = 'data/backtests/chess.json'
const CHESS_SPLIT_FILE = 'data/backtests/report-0.3.1-chess-dates-2026-12-01.json'

export type MonitorBin = {
  label: string
  lower: number
  upper: number
  count: number
  meanPredicted: number | null
  observed: number | null
}

export type RollingScore = {
  window: number
  counted: number
  complete: boolean
  brier: number | null
  logLoss: number | null
}

export type ResolvedModel = {
  sport: string
  modelId: string
  modelVersion: string
  counted: number
  from: string | null
  to: string | null
  evaluatedFrom: string | null
  evaluatedTo: string | null
  brier: number | null
  logLoss: number | null
  accuracy: number | null
  rolling: RollingScore[]
  baseline: {
    source: string
    methodology: string
    checkedOn: string
    from: string
    to: string
    counted: number
    brier: number | null
    logLoss: number | null
  } | null
  brierAlert: boolean
  brierAlertReason: string
  calibration: MonitorBin[]
  sentences: string[]
}

export type DriftBin = {
  label: string
  reference: number
  recent: number
}

export type DriftFeature = {
  name: string
  sport: PsiSport
  detail: string
  source: string
  kind: 'categorical' | 'numeric'
  /** Recent rows required before this sport's PSI can open an issue. */
  minimumRecent: number
  reference: { role: 'training window'; from: string; to: string; count: number }
  recent: { role: 'last 90 days'; from: string; to: string; count: number }
  psi: number | null
  band: PsiBand | 'insufficient-data' | 'not-computed'
  alert: boolean
  reason: string
  bins: DriftBin[]
}

export type BacktestCalibration = {
  label: 'Backtest, not the locked forecasts'
  source: string
  sport: string
  methodology: string
  checkedOn: string
  from: string
  to: string
  counted: number
  brier: number | null
  logLoss: number | null
  accuracy: number | null
  note: string
  calibration: MonitorBin[]
  sentences: string[]
}

export type CalibrationReport = {
  schema: typeof MONITOR_SCHEMA
  producedBy: 'npm run monitor:calibration'
  disclaimer: string
  disclaimerUrl: string
  probabilitiesOnly: true
  thresholds: {
    psiStableBelow: number
    psiAlertAt: number
    psiShareFloor: number
    psiMinimumEachWindow: number
    psiRecentMinimum: { cricket: number; chess: number }
    numericBins: number
    recentDays: number
    rollingWindows: number[]
    brierMargin: number
    note: string
  }
  sources: { path: string; role: string; checkedOn?: string; from?: string; to?: string }[]
  resolved: {
    source: string
    counted: number
    chessResolved: number
    models: ResolvedModel[]
  }
  backtest: BacktestCalibration
  drift: { features: DriftFeature[] }
  alert: boolean
  reasons: string[]
}

type TrackFile = {
  predictions: {
    id: string
    fixtureId: string
    sport: string
    modelId: string
    modelVersion: string
    locked: boolean
    probabilities: { id: string; probability: number }[]
  }[]
  evaluations: {
    predictionId: string
    fixtureId: string
    sport: string
    modelId: string
    modelVersion: string
    evaluatedAt: string
    actualId: string
  }[]
  fixtures: { id: string; startsAt: string }[]
}

type ReportSport = {
  sport: string
  methodology: string
  sample: { from: string; to: string; checkedOn: string }
  engine: {
    counted: number
    accuracy: number | null
    brier: number | null
    logLoss: number | null
    note?: string
  }
  calibration: CalibrationBucket[]
  retune: { trainFrom: string; trainTo: string } | null
}

type MatchFile = {
  checkedOn: string
  window: { from: string; to: string }
  records: {
    eventDate: string
    scoreable: boolean
    outcome: string | null
    cricketFormat?: string
    homeId?: string | null
    whiteElo?: number
    blackElo?: number
  }[]
}

type ChessSplit = {
  checkedOn: string
  split: { trainFrom: string; trainTo: string; heldOutFrom: string; heldOutTo: string }
}

function readJson<T>(root: string, file: string): T {
  return JSON.parse(readFileSync(path.join(root, file), 'utf8')) as T
}

function day(iso: string): string {
  return iso.slice(0, 10)
}

function between(date: string, from: string, to: string): boolean {
  return date >= from && date <= to
}

function fmt(value: number, digits: number): string {
  return value.toFixed(digits)
}

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

function binsFromAggregate(buckets: CalibrationBucket[]): MonitorBin[] {
  return buckets.map((bucket) => ({
    label: bucket.label,
    lower: bucket.lower,
    upper: bucket.upper,
    count: bucket.count,
    meanPredicted: bucket.meanPredicted,
    observed: bucket.observed,
  }))
}

export function reliabilitySentence(input: {
  scope: string
  lower: number
  upper: number
  count: number
  meanPredicted: number
  observed: number
}): string {
  const low = Math.round(input.lower * 100)
  const high = Math.round(input.upper * 100)
  return `We said ${percent(input.meanPredicted)} on average where the favourite was given ${low}% to ${high}% (${input.count.toLocaleString('en-GB')} ${input.scope}). It happened ${percent(input.observed)} of the time.`
}

function sentencesFor(scope: string, bins: MonitorBin[], emptyNote: string | null): string[] {
  const lines = bins
    .filter((bin) => bin.count > 0 && bin.meanPredicted != null && bin.observed != null)
    .map((bin) =>
      reliabilitySentence({
        scope,
        lower: bin.lower,
        upper: bin.upper,
        count: bin.count,
        meanPredicted: bin.meanPredicted as number,
        observed: bin.observed as number,
      }),
    )
  const seventy = bins.find((bin) => bin.lower === 0.7 && bin.upper === 0.8)
  if (emptyNote && (!seventy || seventy.count === 0)) lines.unshift(emptyNote)
  return lines
}

function edgeText(value: number): string {
  return Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1)
}

function numericLabels(edges: number[]): string[] {
  if (edges.length === 0) return ['all values']
  const labels: string[] = []
  for (let index = 0; index <= edges.length; index += 1) {
    if (index === 0) labels.push(`under ${edgeText(edges[0]!)}`)
    else if (index === edges.length) labels.push(`${edgeText(edges[index - 1]!)} and over`)
    else labels.push(`${edgeText(edges[index - 1]!)} to ${edgeText(edges[index]!)}`)
  }
  return labels
}

function formatLabel(key: string): string {
  if (key === 't20') return 'T20'
  if (key === 'odi') return 'ODI'
  if (key === 'test') return 'Test'
  if (key === 'home') return 'Home side recorded'
  if (key === 'none') return 'No home side'
  return key
}

function featureFromCounts(input: {
  name: string
  sport: PsiSport
  detail: string
  source: string
  kind: 'categorical' | 'numeric'
  referenceWindow: { from: string; to: string }
  recentWindow: { from: string; to: string }
  labels: string[]
  reference: number[]
  recent: number[]
}): DriftFeature {
  const minimumRecent = PSI_RECENT_MINIMUM[input.sport]
  const referenceCount = input.reference.reduce((sum, count) => sum + count, 0)
  const recentCount = input.recent.reduce((sum, count) => sum + count, 0)
  const psi = populationStability(input.reference, input.recent)
  const insufficient = recentCount < minimumRecent
  const band = psi == null ? 'not-computed' : insufficient ? 'insufficient-data' : psiBand(psi)
  const alert = psiShouldAlert({ psi, referenceCount, recentCount, minimumRecent })
  const countText = `Reference ${referenceCount.toLocaleString('en-GB')} (${input.referenceWindow.from} to ${input.referenceWindow.to}). Recent ${recentCount.toLocaleString('en-GB')} (${input.recentWindow.from} to ${input.recentWindow.to}).`
  let reason: string
  if (psi == null) {
    reason = `${input.name} has an empty window, so PSI is not computed. ${countText}`
  } else if (insufficient) {
    reason = `${input.name} has insufficient data. The recent window has ${recentCount.toLocaleString('en-GB')} rows. This sport needs at least ${minimumRecent.toLocaleString('en-GB')} recent rows before PSI can open an issue. ${countText}`
  } else if (referenceCount < PSI_MINIMUM_EACH_WINDOW) {
    reason = `${input.name} PSI is ${fmt(psi, 3)}. The reference window is short of ${PSI_MINIMUM_EACH_WINDOW}, so this does not open an issue. ${countText}`
  } else if (band === 'stable') {
    reason = `${input.name} PSI is ${fmt(psi, 3)}, below ${PSI_STABLE_BELOW.toFixed(2)}. No significant shift. ${countText}`
  } else if (band === 'moderate') {
    reason = `${input.name} PSI is ${fmt(psi, 3)}, from ${PSI_STABLE_BELOW.toFixed(2)} up to ${PSI_ALERT_AT.toFixed(2)}. Moderate shift. No issue. ${countText}`
  } else {
    reason = `${input.name} PSI is ${fmt(psi, 3)}, at or above ${PSI_ALERT_AT.toFixed(2)}. Large shift. ${countText}`
  }
  return {
    name: input.name,
    sport: input.sport,
    detail: input.detail,
    source: input.source,
    kind: input.kind,
    minimumRecent,
    reference: { role: 'training window', ...input.referenceWindow, count: referenceCount },
    recent: { role: 'last 90 days', ...input.recentWindow, count: recentCount },
    psi,
    band,
    alert,
    reason,
    bins: input.labels.map((label, index) => ({
      label,
      reference: input.reference[index] ?? 0,
      recent: input.recent[index] ?? 0,
    })),
  }
}

function categoricalFeature(
  base: Omit<Parameters<typeof featureFromCounts>[0], 'kind' | 'labels' | 'reference' | 'recent'>,
  referenceLabels: string[],
  recentLabels: string[],
): DriftFeature {
  const bins = categoricalBinCounts(referenceLabels, recentLabels)
  return featureFromCounts({
    ...base,
    kind: 'categorical',
    labels: bins.keys.map(formatLabel),
    reference: bins.reference,
    recent: bins.recent,
  })
}

function numericFeature(
  base: Omit<Parameters<typeof featureFromCounts>[0], 'kind' | 'labels' | 'reference' | 'recent'>,
  referenceValues: number[],
  recentValues: number[],
): DriftFeature {
  if (referenceValues.length === 0 || recentValues.length === 0) {
    return featureFromCounts({
      ...base,
      kind: 'numeric',
      labels: [],
      reference: [],
      recent: [],
    })
  }
  const bins = numericBinCounts(referenceValues, recentValues, NUMERIC_BINS)
  return featureFromCounts({
    ...base,
    kind: 'numeric',
    labels: numericLabels(bins.edges),
    reference: bins.reference,
    recent: bins.recent,
  })
}

export function buildCalibrationReport(root = process.cwd()): CalibrationReport {
  const track = readJson<TrackFile>(root, TRACK_FILE)
  const sports = readJson<ReportSport[]>(root, REPORT_FILE)
  const cricketFile = readJson<MatchFile>(root, CRICKET_FILE)
  const chessFile = readJson<MatchFile>(root, CHESS_FILE)
  const chessSplit = readJson<ChessSplit>(root, CHESS_SPLIT_FILE)
  const cricketReport = sports.find((row) => row.sport === 'cricket' && row.methodology === '0.2.0-draft')
  if (!cricketReport || !cricketReport.retune) throw new Error('report.json has no cricket 0.2.0-draft walk-forward.')

  const fixtures = new Map(track.fixtures.map((fixture) => [fixture.id, fixture]))
  const predictions = new Map(track.predictions.map((prediction) => [prediction.id, prediction]))
  const scored = track.evaluations.map((evaluation) => {
    const prediction = predictions.get(evaluation.predictionId)
    const fixture = fixtures.get(evaluation.fixtureId)
    if (!prediction || !prediction.locked) throw new Error(`Resolved forecast ${evaluation.predictionId} has no locked probabilities.`)
    if (!fixture) throw new Error(`Resolved forecast ${evaluation.predictionId} has no fixture.`)
    const actualIndex = prediction.probabilities.findIndex((outcome) => outcome.id === evaluation.actualId)
    if (actualIndex < 0) throw new Error(`Resolved forecast ${evaluation.predictionId} does not name the actual outcome.`)
    const probabilities = prediction.probabilities.map((outcome) => outcome.probability)
    return {
      sport: evaluation.sport,
      modelId: evaluation.modelId,
      modelVersion: evaluation.modelVersion,
      startsAt: fixture.startsAt,
      evaluatedAt: evaluation.evaluatedAt,
      brier: multiclassBrier(probabilities, actualIndex),
      logLoss: logLoss(probabilities, actualIndex),
      probabilities,
      actualIndex,
    }
  })
  scored.sort((left, right) => left.startsAt.localeCompare(right.startsAt) || left.modelId.localeCompare(right.modelId))

  const modelKeys = [...new Set(scored.map((row) => row.modelId))]
  const models: ResolvedModel[] = modelKeys.map((modelId) => {
    const rows = scored.filter((row) => row.modelId === modelId)
    const first = rows[0]
    if (!first) throw new Error(`Model ${modelId} disappeared while grouping.`)
    const aggregate = aggregateMetrics(rows.map((row) => ({ probabilities: row.probabilities, actualIndex: row.actualIndex })))
    const briers = rows.map((row) => row.brier)
    const losses = rows.map((row) => row.logLoss)
    const rolling = ROLLING_WINDOWS.map((window) => {
      const brier = rollingMean(briers, window)
      const loss = rollingMean(losses, window)
      return { window, counted: brier.counted, complete: brier.complete, brier: brier.mean, logLoss: loss.mean }
    })
    const published = sports.find((row) => row.sport === first.sport && row.methodology === first.modelVersion) ?? null
    const baseline = published
      ? {
          source: REPORT_FILE,
          methodology: published.methodology,
          checkedOn: published.sample.checkedOn,
          from: published.sample.from,
          to: published.sample.to,
          counted: published.engine.counted,
          brier: published.engine.brier,
          logLoss: published.engine.logLoss,
        }
      : null
    const alerting = rolling.filter((window) =>
      brierWorseThanBaseline({ mean: window.brier, complete: window.complete, baseline: baseline?.brier ?? null }),
    )
    const brierAlert = alerting.length > 0
    const starts = rows.map((row) => day(row.startsAt)).sort()
    const evaluated = rows.map((row) => day(row.evaluatedAt)).sort()
    let brierAlertReason: string
    if (!baseline || baseline.brier == null) {
      brierAlertReason = `${first.modelVersion} has ${rows.length} resolved forecasts and no published walk-forward baseline, so the Brier alert stays off.`
    } else if (rolling.every((window) => !window.complete)) {
      brierAlertReason = `${rows.length} resolved forecasts are short of ${ROLLING_WINDOWS[0]}, so the rolling Brier alert stays off. The walk-forward baseline is ${fmt(baseline.brier, 3)} on ${baseline.counted.toLocaleString('en-GB')} matches.`
    } else if (!brierAlert) {
      const complete = rolling.filter((window) => window.complete)
      brierAlertReason = `Complete rolling Brier ${complete.map((window) => `${window.window}: ${fmt(window.brier ?? 0, 3)}`).join(', ')} is not more than ${BRIER_ALERT_MARGIN.toFixed(2)} above the walk-forward baseline ${fmt(baseline.brier, 3)}.`
    } else {
      brierAlertReason = alerting
        .map(
          (window) =>
            `Last ${window.window} Brier ${fmt(window.brier ?? 0, 3)} is more than ${BRIER_ALERT_MARGIN.toFixed(2)} above the walk-forward baseline ${fmt(baseline.brier ?? 0, 3)}.`,
        )
        .join(' ')
    }
    const calibration = binsFromAggregate(aggregate.calibration)
    return {
      sport: first.sport,
      modelId,
      modelVersion: first.modelVersion,
      counted: rows.length,
      from: starts[0] ?? null,
      to: starts[starts.length - 1] ?? null,
      evaluatedFrom: evaluated[0] ?? null,
      evaluatedTo: evaluated[evaluated.length - 1] ?? null,
      brier: aggregate.brier,
      logLoss: aggregate.logLoss,
      accuracy: aggregate.accuracy,
      rolling,
      baseline,
      brierAlert,
      brierAlertReason,
      calibration,
      sentences: sentencesFor(
        rows.length === 1 ? 'resolved forecast' : 'resolved forecasts',
        calibration,
        'None of the resolved forecasts put the favourite between 70% and 80%.',
      ),
    }
  })

  const backtestBins = binsFromAggregate(cricketReport.calibration)
  const backtest: BacktestCalibration = {
    label: 'Backtest, not the locked forecasts',
    source: REPORT_FILE,
    sport: 'cricket',
    methodology: cricketReport.methodology,
    checkedOn: cricketReport.sample.checkedOn,
    from: cricketReport.sample.from,
    to: cricketReport.sample.to,
    counted: cricketReport.engine.counted,
    brier: cricketReport.engine.brier,
    logLoss: cricketReport.engine.logLoss,
    accuracy: cricketReport.engine.accuracy,
    note: cricketReport.engine.note ?? '',
    calibration: backtestBins,
    sentences: sentencesFor('backtest matches', backtestBins, null),
  }

  const cricketTrain = { from: cricketReport.retune.trainFrom, to: cricketReport.retune.trainTo }
  const cricketRecent = { from: inclusiveStart(cricketFile.window.to, RECENT_DAYS), to: cricketFile.window.to }
  const chessTrain = { from: chessSplit.split.trainFrom, to: chessSplit.split.trainTo }
  const chessRecent = { from: inclusiveStart(chessFile.window.to, RECENT_DAYS), to: chessFile.window.to }
  const cricketRows = cricketFile.records.filter((row) => row.scoreable && row.outcome)
  const cricketReference = cricketRows.filter((row) => between(row.eventDate, cricketTrain.from, cricketTrain.to))
  const cricketRecentRows = cricketRows.filter((row) => between(row.eventDate, cricketRecent.from, cricketRecent.to))
  const chessRows = chessFile.records.filter(
    (row) => row.scoreable && row.outcome && typeof row.whiteElo === 'number' && typeof row.blackElo === 'number',
  )
  const chessReference = chessRows.filter((row) => between(row.eventDate, chessTrain.from, chessTrain.to))
  const chessRecentRows = chessRows.filter((row) => between(row.eventDate, chessRecent.from, chessRecent.to))

  const features: DriftFeature[] = [
    categoricalFeature(
      {
        name: 'Cricket match format',
        sport: 'cricket',
        detail: 'Test, ODI or T20 on the stored match. This is an input the cricket forecast uses.',
        source: CRICKET_FILE,
        referenceWindow: cricketTrain,
        recentWindow: cricketRecent,
      },
      cricketReference.map((row) => row.cricketFormat ?? 'unknown'),
      cricketRecentRows.map((row) => row.cricketFormat ?? 'unknown'),
    ),
    categoricalFeature(
      {
        name: 'Cricket home side recorded',
        sport: 'cricket',
        detail: 'Whether the match file names a home side. A blank home side stays neutral in the forecast.',
        source: CRICKET_FILE,
        referenceWindow: cricketTrain,
        recentWindow: cricketRecent,
      },
      cricketReference.map((row) => (row.homeId ? 'home' : 'none')),
      cricketRecentRows.map((row) => (row.homeId ? 'home' : 'none')),
    ),
    numericFeature(
      {
        name: 'Chess White rating',
        sport: 'chess',
        detail: 'Published White rating on the stored game. Decile cuts come from the training window and are applied unchanged to the recent games.',
        source: CHESS_FILE,
        referenceWindow: chessTrain,
        recentWindow: chessRecent,
      },
      chessReference.map((row) => row.whiteElo as number),
      chessRecentRows.map((row) => row.whiteElo as number),
    ),
    numericFeature(
      {
        name: 'Chess Black rating',
        sport: 'chess',
        detail: 'Published Black rating on the stored game. Decile cuts come from the training window and are applied unchanged to the recent games.',
        source: CHESS_FILE,
        referenceWindow: chessTrain,
        recentWindow: chessRecent,
      },
      chessReference.map((row) => row.blackElo as number),
      chessRecentRows.map((row) => row.blackElo as number),
    ),
    numericFeature(
      {
        name: 'Chess rating gap',
        sport: 'chess',
        detail: 'Absolute gap between the published White and Black ratings. Decile cuts come from the training window.',
        source: CHESS_FILE,
        referenceWindow: chessTrain,
        recentWindow: chessRecent,
      },
      chessReference.map((row) => Math.abs((row.whiteElo as number) - (row.blackElo as number))),
      chessRecentRows.map((row) => Math.abs((row.whiteElo as number) - (row.blackElo as number))),
    ),
  ]

  const reasons = [
    ...models.filter((model) => model.brierAlert).map((model) => model.brierAlertReason),
    ...features.filter((feature) => feature.alert).map((feature) => feature.reason),
  ]

  return {
    schema: MONITOR_SCHEMA,
    producedBy: 'npm run monitor:calibration',
    disclaimer: FORECAST_DISCLAIMER,
    disclaimerUrl: BEGAMBLEAWARE_URL,
    probabilitiesOnly: true,
    thresholds: {
      psiStableBelow: PSI_STABLE_BELOW,
      psiAlertAt: PSI_ALERT_AT,
      psiShareFloor: PSI_SHARE_FLOOR,
      psiMinimumEachWindow: PSI_MINIMUM_EACH_WINDOW,
      psiRecentMinimum: { cricket: PSI_RECENT_MINIMUM.cricket, chess: PSI_RECENT_MINIMUM.chess },
      numericBins: NUMERIC_BINS,
      recentDays: RECENT_DAYS,
      rollingWindows: [...ROLLING_WINDOWS],
      brierMargin: BRIER_ALERT_MARGIN,
      note: 'PSI below 0.10 is no significant shift. From 0.10 up to 0.25 is a moderate shift and does not open an issue. 0.25 or above opens an issue only when the recent window is large enough: 30 rows for cricket and 200 rows for chess. The reference window still needs 30 rows. Fewer recent rows is insufficient data and does not open an issue. Numeric bins are deciles of the training window, applied unchanged to the recent window. An empty bin is kept. A bin share below 0.0001 is raised to 0.0001 so the logarithm is defined, and the shares are not scaled back to 1. Rolling Brier alerts when a complete window of 30 or 90 resolved forecasts is more than 0.05 above that model’s published walk-forward Brier. A shorter window is shown and does not alert.',
    },
    sources: [
      { path: TRACK_FILE, role: 'Locked forecasts and the results they were scored against' },
      {
        path: REPORT_FILE,
        role: 'Cricket walk-forward baseline and backtest calibration',
        checkedOn: cricketReport.sample.checkedOn,
        from: cricketReport.sample.from,
        to: cricketReport.sample.to,
      },
      {
        path: CRICKET_FILE,
        role: 'Cricket match-file inputs for PSI',
        checkedOn: cricketFile.checkedOn,
        from: cricketFile.window.from,
        to: cricketFile.window.to,
      },
      {
        path: CHESS_FILE,
        role: 'Chess published ratings for PSI',
        checkedOn: chessFile.checkedOn,
        from: chessFile.window.from,
        to: chessFile.window.to,
      },
      {
        path: CHESS_SPLIT_FILE,
        role: 'Chess training window',
        checkedOn: chessSplit.checkedOn,
        from: chessSplit.split.trainFrom,
        to: chessSplit.split.trainTo,
      },
    ],
    resolved: {
      source: TRACK_FILE,
      counted: scored.length,
      chessResolved: scored.filter((row) => row.sport === 'chess').length,
      models,
    },
    backtest,
    drift: { features },
    alert: reasons.length > 0,
    reasons,
  }
}
