import { DEFAULT_TUNE_GRID, promotionAllowed, retuneParameters, type TuneCandidate, type TuneResult } from '../predictions/tune'
import type { AggregateMetrics } from '../predictions/metrics'
import { aggregateMetrics } from '../predictions/metrics'
import { backtestHistory, type ScoredEvent } from '../predictions/backtest'
import type { ScoringConfig } from '../scoring/types'
import { baselineReport, contextByMatch, type MatchContext } from './baselines'
import { datasetSummary, studyPeople, toStudyResults } from './dataset'
import type { BacktestDataset } from './types'

export type MetricRow = {
  name: string
  counted: number
  accuracy: number | null
  brier: number | null
  logLoss: number | null
  note?: string
}

export type StudyReport = {
  sport: 'cricket' | 'chess'
  methodology: string
  publication: 'backtest-only'
  sample: ReturnType<typeof datasetSummary> & {
    checkedOn: string
    sourceIndexUrl: string
    licence: string
  }
  engine: MetricRow
  baselines: MetricRow[]
  slices: MetricRow[]
  calibration: AggregateMetrics['calibration']
  retune: null | {
    grid: typeof DEFAULT_TUNE_GRID
    trainDates: number
    heldOutDates: number
    trainFrom: string | null
    trainTo: string | null
    heldOutFrom: string | null
    heldOutTo: string | null
    defaultHeldOut: MetricRow
    tunedHeldOut: MetricRow
    tunedTrain: MetricRow
    candidate: TuneCandidate
    improved: boolean
    gain: number | null
    promotionAllowed: boolean
  }
}

export function evaluateDataset(
  dataset: BacktestDataset,
  config: ScoringConfig,
  options?: { retune?: boolean; onProgress?: (message: string) => void },
): StudyReport {
  const onProgress = options?.onProgress
  const results = toStudyResults(dataset.records)
  const people = studyPeople(dataset.records)
  onProgress?.(`${dataset.sport}: walk-forward on ${results.length} scoreable results`)
  const report = backtestHistory({ config, people, results })
  const context = contextByMatch(dataset.records)
  const baselines = baselineReport({ sport: dataset.sport, config, events: report.events, context })
  const summary = datasetSummary(dataset)
  const tuned =
    options?.retune === false
      ? null
      : retuneParameters({
          config,
          people,
          results,
          grid: DEFAULT_TUNE_GRID,
          holdoutFraction: 0.25,
          onProgress: ({ index, total, candidate }) => {
            onProgress?.(
              `${dataset.sport}: retune ${index + 1}/${total} K ${candidate.kFactor}, half-life ${candidate.decayHalfLifeMonths}, recent ${candidate.recentWeightFactor}`,
            )
          },
        })
  return {
    sport: dataset.sport,
    methodology: config.version,
    publication: 'backtest-only',
    sample: {
      ...summary,
      checkedOn: dataset.checkedOn,
      sourceIndexUrl: dataset.licence.sourceIndexUrl,
      licence: dataset.licence.credit,
    },
    engine: metric('Engine 0.2.0-draft', report, 'Walk-forward. Ratings use only earlier dates, inside the published 12-month window.'),
    baselines: baselines.map((row) => metric(row.name, row, row.note)),
    slices: slices(dataset, report.events, context, config),
    calibration: report.calibration,
    retune: tuned ? retuneBlock(tuned) : null,
  }
}

function slices(
  dataset: BacktestDataset,
  events: ScoredEvent[],
  context: Map<string, MatchContext>,
  config: ScoringConfig,
): MetricRow[] {
  const rows: MetricRow[] = []
  const experienced = experiencedEvents(events, config.minActivity)
  rows.push(
    metric(
      `Both sides have ${config.minActivity}+ earlier results`,
      aggregateMetrics(experienced),
      'Same forecasts as the full walk-forward. The slice drops cold-start matches.',
    ),
  )
  if (dataset.sport === 'cricket') {
    for (const format of ['test', 'odi', 't20'] as const) {
      const picked = events.filter((event) => context.get(event.sourceEventId)?.format === format)
      rows.push(metric(`Format ${format.toUpperCase()}`, aggregateMetrics(picked), 'Walk-forward rows of this format only.'))
    }
    const full = events.filter((event) => context.get(event.sourceEventId)?.fullMember)
    rows.push(
      metric(
        'Full-member v full-member',
        aggregateMetrics(full),
        'Both sides are ICC full members. Afghanistan matches are absent from the Cricsheet downloads used here.',
      ),
    )
    const atHome = events.filter((event) => {
      const homeId = context.get(event.sourceEventId)?.homeId
      return Boolean(homeId && event.forecast.outcomes.some((outcome) => outcome.id === homeId))
    })
    rows.push(metric('Home venue', aggregateMetrics(atHome), 'A home side was identified. Same forecasts as the full run.'))
    const neutral = events.filter((event) => !atHome.includes(event))
    rows.push(metric('Neutral or unknown venue', aggregateMetrics(neutral), 'No home side was identified.'))
  }
  return rows
}

function experiencedEvents(events: ScoredEvent[], minimum: number): ScoredEvent[] {
  const prior = new Map<string, number>()
  const pending: ScoredEvent[] = []
  const kept: ScoredEvent[] = []
  let openDate = ''
  const flush = () => {
    for (const event of pending) {
      for (const side of event.forecast.ratings) prior.set(side.personId, (prior.get(side.personId) ?? 0) + 1)
    }
    pending.length = 0
  }
  for (const event of [...events].sort((a, b) => a.date.localeCompare(b.date) || a.eventId.localeCompare(b.eventId))) {
    if (event.date !== openDate) {
      flush()
      openDate = event.date
    }
    const ready = event.forecast.ratings.length >= 2 && event.forecast.ratings.every((side) => (prior.get(side.personId) ?? 0) >= minimum)
    if (ready) kept.push(event)
    pending.push(event)
  }
  return kept
}

function retuneBlock(tuned: TuneResult): StudyReport['retune'] {
  const gain =
    tuned.current.heldOut.logLoss == null || tuned.best.heldOut.logLoss == null
      ? null
      : tuned.current.heldOut.logLoss - tuned.best.heldOut.logLoss
  return {
    grid: DEFAULT_TUNE_GRID,
    trainDates: tuned.trainDates.length,
    heldOutDates: tuned.heldOutDates.length,
    trainFrom: tuned.trainDates[0] ?? null,
    trainTo: tuned.trainDates.at(-1) ?? null,
    heldOutFrom: tuned.heldOutDates[0] ?? null,
    heldOutTo: tuned.heldOutDates.at(-1) ?? null,
    defaultHeldOut: metric('Default held-out', tuned.current.heldOut, 'Published K, half-life and recent-weight factor.'),
    tunedHeldOut: metric('Tuned held-out', tuned.best.heldOut, 'Train-set winner, scored on the held-out dates.'),
    tunedTrain: metric('Tuned train', tuned.best.train, 'The grid point with the lowest training log loss.'),
    candidate: tuned.best.candidate,
    improved: tuned.improved,
    gain,
    promotionAllowed: promotionAllowed({
      improved: tuned.improved,
      heldOutCount: tuned.best.heldOut.counted,
      gain: gain ?? 0,
    }),
  }
}

function metric(name: string, source: AggregateMetrics, note?: string): MetricRow {
  return {
    name,
    counted: source.counted,
    accuracy: source.accuracy,
    brier: source.brier,
    logLoss: source.logLoss,
    note,
  }
}
