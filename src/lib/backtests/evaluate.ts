import { DEFAULT_TUNE_GRID, promotionAllowed, retuneParameters, type TuneCandidate, type TuneResult } from '../predictions/tune'
import type { AggregateMetrics } from '../predictions/metrics'
import { aggregateMetrics } from '../predictions/metrics'
import { backtestHistory, type ScoredEvent } from '../predictions/backtest'
import type { ContextFit } from '../predictions/method030'
import type { EnginePerson, EngineResult, ScoringConfig } from '../scoring/types'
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
  /** Method 0.3.0 walk-forward after the last match has been added to the fit. */
  contextFit: ContextFit | null
  /** Cricket 0.3.0 rows with a winner. Same matches the 0.2.0 walk-forward scores. */
  decisive: MetricRow | null
  /** Walk-forward rows grouped by the calendar year of the match date. */
  years: MetricRow[]
  /** Winner-only year rows. Present when the headline includes draws. */
  yearsDecisive: MetricRow[] | null
  /** Mean Test draw probability against the observed draw rate. Null when the forecast has no draw. */
  testDraw: null | {
    matches: number
    draws: number
    meanPredicted: number | null
    observed: number | null
  }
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
    contextFit: { current: ContextFit | null; best: ContextFit | null } | null
  }
}

export function evaluateDataset(
  dataset: BacktestDataset,
  config: ScoringConfig,
  options?: {
    retune?: boolean
    /** Replaces the K / half-life / recent-weight grid. A one-point grid scores the published parameters on the held-out dates. */
    grid?: typeof DEFAULT_TUNE_GRID
    onProgress?: (message: string) => void
  },
): StudyReport {
  const onProgress = options?.onProgress
  const { results, people } = engineResults(dataset, config)
  const context = contextByMatch(dataset.records)
  const method030 = Boolean(config.forecast?.cricketContext || config.forecast?.chessContext)
  onProgress?.(`${dataset.sport}: walk-forward on ${results.length} results (${config.version})`)
  const report = backtestHistory({
    config,
    people,
    results,
    matchContext: method030 ? context : undefined,
  })
  const baselineEvents =
    dataset.sport === 'cricket' && config.forecast?.cricketContext
      ? report.events.filter((event) => event.actualId !== 'draw')
      : report.events
  const baselines = baselineReport({ sport: dataset.sport, config, events: baselineEvents, context })
  const decisiveEvents = report.events.filter((event) => event.actualId !== 'draw')
  const decisive =
    decisiveEvents.length === report.events.length
      ? null
      : metric(
          'Decisive results',
          aggregateMetrics(decisiveEvents),
          'Winners only. Test draws stay in the 0.3.0 headline and out of this row, so it lines up with the 0.2.0 match list.',
        )
  const summary = datasetSummary(dataset)
  const tuned =
    options?.retune === false
      ? null
      : retuneParameters({
          config,
          people,
          results,
          grid: options?.grid ?? DEFAULT_TUNE_GRID,
          holdoutFraction: 0.25,
          onProgress: ({ index, total, candidate }) => {
            onProgress?.(
              `${dataset.sport}: retune ${index + 1}/${total} K ${candidate.kFactor}, half-life ${candidate.decayHalfLifeMonths}, recent ${candidate.recentWeightFactor}`,
            )
          },
          matchContext: method030 ? context : undefined,
          splitDates: config.forecast?.cricketContext
            ? [...new Set(toStudyResults(dataset.records).map((result) => result.eventDate))].sort()
            : undefined,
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
    engine: metric(`Engine ${config.version}`, report, engineNote(config)),
    decisive,
    years: yearRows(report.events),
    yearsDecisive: decisive ? yearRows(decisiveEvents) : null,
    testDraw: config.forecast?.cricketContext ? testDrawSummary(report.events, context) : null,
    baselines: baselines.map((row) => metric(row.name, row, row.note)),
    slices: slices(dataset, report.events, context, config),
    calibration: report.calibration,
    contextFit: report.contextFit ?? null,
    retune: tuned ? retuneBlock(tuned, options?.grid ?? DEFAULT_TUNE_GRID) : null,
  }
}

function engineResults(
  dataset: BacktestDataset,
  config: ScoringConfig,
): { results: EngineResult[]; people: EnginePerson[] } {
  const results = toStudyResults(dataset.records)
  const people = studyPeople(dataset.records)
  if (!config.forecast?.cricketContext) return { results, people }
  const seen = new Set(people.map((person) => person.id))
  for (const record of dataset.records) {
    if (record.scoreable || record.outcome !== 'draw' || record.cricketFormat !== 'test') continue
    results.push({
      id: record.id,
      personId: record.personId,
      opponentId: record.opponentId,
      eventId: record.matchId,
      eventDate: record.eventDate,
      eventTier: record.eventTier,
      outcome: 'draw',
      cricketFormat: 'test',
      status: 'verified',
      secondSourceUrl: record.sourceUrl,
    })
    for (const id of [record.personId, record.opponentId]) {
      if (seen.has(id)) continue
      seen.add(id)
      people.push({ id, status: 'active' })
    }
  }
  people.sort((a, b) => a.id.localeCompare(b.id))
  return { results, people }
}

function engineNote(config: ScoringConfig): string {
  if (config.forecast?.cricketStudy) {
    return 'Walk-forward 0.3.1-draft. Format ratings, a home offset per format and the Test draw curve use only earlier dates. A neutral venue adds 0. Test draws are included here.'
  }
  if (config.forecast?.cricketContext) {
    return 'Walk-forward 0.3.0-draft. Format ratings, the home offset and Test ν use only earlier dates. A neutral venue adds 0. Test draws are included here.'
  }
  if (config.forecast?.chessContext) {
    return 'Walk-forward 0.3.0-draft. White’s offset and the draw curve use only earlier games. The cold start is the published classical ν. The White and slope grids are the widened November 2026 search.'
  }
  return 'Walk-forward. Ratings use only earlier dates, inside the published 12-month window.'
}

function yearRows(events: ScoredEvent[]): MetricRow[] {
  const groups = new Map<string, ScoredEvent[]>()
  for (const event of events) {
    const year = event.date.slice(0, 4)
    const list = groups.get(year) ?? []
    list.push(event)
    groups.set(year, list)
  }
  return [...groups.keys()].sort().map((year) =>
    metric(`Year ${year}`, aggregateMetrics(groups.get(year) ?? []), 'Walk-forward rows whose match date falls in this calendar year.'),
  )
}

function testDrawSummary(
  events: ScoredEvent[],
  context: Map<string, MatchContext>,
): StudyReport['testDraw'] {
  const tests = events.filter((event) => context.get(event.sourceEventId)?.format === 'test')
  if (tests.length === 0) return { matches: 0, draws: 0, meanPredicted: null, observed: null }
  let predicted = 0
  let withDraw = 0
  let draws = 0
  for (const event of tests) {
    const index = event.forecast.outcomes.findIndex((outcome) => outcome.id === 'draw')
    if (index >= 0) {
      predicted += event.probabilities[index] ?? 0
      withDraw += 1
    }
    if (event.actualId === 'draw') draws += 1
  }
  return {
    matches: tests.length,
    draws,
    meanPredicted: withDraw > 0 ? predicted / withDraw : null,
    observed: draws / tests.length,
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
    const testDraws = events.filter((event) => event.actualId === 'draw' && context.get(event.sourceEventId)?.format === 'test')
    if (testDraws.length > 0) {
      const decisiveTests = events.filter(
        (event) => context.get(event.sourceEventId)?.format === 'test' && event.actualId !== 'draw',
      )
      rows.push(
        metric(
          'Format TEST, decisive',
          aggregateMetrics(decisiveTests),
          'Test matches with a winner. The paired comparison with 0.2.0 uses this row.',
        ),
      )
    }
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

function retuneBlock(tuned: TuneResult, grid: typeof DEFAULT_TUNE_GRID): StudyReport['retune'] {
  const gain =
    tuned.current.heldOut.logLoss == null || tuned.best.heldOut.logLoss == null
      ? null
      : tuned.current.heldOut.logLoss - tuned.best.heldOut.logLoss
  return {
    grid,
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
    contextFit: tuned.contextFit ?? null,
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
