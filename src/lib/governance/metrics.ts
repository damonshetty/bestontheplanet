import { readRepoJson, readRepoText, type MeasuredMetric, type MetricSource, measured } from './repo'

type ScoreBlock = {
  name?: string
  counted: number
  accuracy: number
  brier: number
  logLoss: number
  note?: string
}

type StudyReport = {
  sport: string
  methodology: string
  sample: { records: number; scoreable: number; from: string; to: string; checkedOn: string }
  engine: ScoreBlock
  baselines: ScoreBlock[]
  slices: ScoreBlock[]
  retune: {
    trainFrom: string
    trainTo: string
    heldOutFrom: string
    heldOutTo: string
    heldOutDates: number
    defaultHeldOut: ScoreBlock
    gain: number
    promotionAllowed: boolean
  }
}

const REPORT_020 = {
  file: 'data/backtests/report.json',
  command: 'npm run backtest:real',
  commit: 'd46b9491d3dc34a0e6170870bf8efd87fdeb292b',
} as const

const REPORT_030 = {
  file: 'data/backtests/report-0.3.json',
  command: 'npm run backtest:030',
  commit: '41e8810ecc455007433bb5199b63420344d0c23b',
} as const

const REPORT_031 = {
  file: 'data/backtests/report-0.3.1.json',
  command: 'npm run backtest:031',
  commit: '818865dfc2fade366e46190863bf8e6f4be2ea3b',
} as const

const CHESS_DATES = {
  file: 'data/backtests/report-0.3.1-chess-dates-2026-12-01.json',
  command: 'npm run backtest:chess-dates',
  commit: 'e10e54c8eb0ceea97e54279a9a7f2ce157a8430f',
} as const

const SERVICE_BACKTEST = {
  file: 'services/forecast/reports/backtest.json',
  command:
    'dotnet run --project src/BestOnThePlanet.Forecast.Worker -c Release -- backtest --history fixtures/history.json --output reports',
  commit: '14ff893be7d823ff884e7dd3b60c706f94eccf07',
} as const

const TRACK = {
  file: 'data/live/track.json',
  command: 'npm run promote:chess',
  commit: 'e10e54c8eb0ceea97e54279a9a7f2ce157a8430f',
} as const

export const SOURCE_COMMITS = {
  report020: REPORT_020,
  report030: REPORT_030,
  report031: REPORT_031,
  chessDates: CHESS_DATES,
  serviceBacktest: SERVICE_BACKTEST,
  track: TRACK,
  cricketFile: {
    file: 'data/backtests/cricket.json',
    command: 'npm run import:backtest:cricsheet',
    commit: 'e10e54c8eb0ceea97e54279a9a7f2ce157a8430f',
  },
  chessFile: {
    file: 'data/backtests/chess.json',
    command: 'npm run import:backtest:lichess',
    commit: '4f295b15374508ae9b9ac8ac8494ab94cc80064f',
  },
  forecastHost: {
    file: 'services/forecast/src/BestOnThePlanet.Forecast.Infrastructure/ForecastHost.cs',
    commit: '8bcd0c2e2ba8f43a6314c14785629b764b5cbdd1',
  },
} as const

function study(file: string): StudyReport[] {
  return readRepoJson<StudyReport[]>(file)
}

function sportStudy(file: string, sport: string): StudyReport {
  const row = study(file).find((entry) => entry.sport === sport)
  if (!row) throw new Error(`${file} has no ${sport} study`)
  return row
}

function source(base: { file: string; command: string; commit: string }, date: string, detail: string): MetricSource {
  return { ...base, date, detail }
}

export function method020(sport: 'cricket' | 'chess'): StudyReport {
  return sportStudy(REPORT_020.file, sport)
}

export function walkForward020(sport: 'cricket' | 'chess'): MeasuredMetric {
  const row = method020(sport)
  return measured(`Walk-forward, engine ${row.methodology}`, row.engine, {
    ...REPORT_020,
    date: row.sample.checkedOn,
    detail: `${row.engine.note ?? ''} Sample ${row.sample.from} to ${row.sample.to}, ${row.sample.records} records.`.trim(),
  })
}

export function heldOut020(sport: 'cricket' | 'chess'): MeasuredMetric {
  const row = method020(sport)
  return measured(`Held-out, published parameters, engine ${row.methodology}`, row.retune.defaultHeldOut, {
    ...REPORT_020,
    date: row.sample.checkedOn,
    detail: `Train ${row.retune.trainFrom} to ${row.retune.trainTo}. Held-out ${row.retune.heldOutFrom} to ${row.retune.heldOutTo} (${row.retune.heldOutDates} dates). Gain ${row.retune.gain}. Promotion allowed: ${row.retune.promotionAllowed}.`,
  })
}

export function coinFlip020(sport: 'cricket' | 'chess'): MeasuredMetric {
  const row = method020(sport)
  const coin = row.baselines.find((baseline) => baseline.name === 'Coin flip')
  if (!coin) throw new Error(`${REPORT_020.file} ${sport} has no coin-flip baseline`)
  return measured('Coin-flip baseline, same walk-forward matches', coin, {
    ...REPORT_020,
    date: row.sample.checkedOn,
    detail: coin.note ?? '',
  })
}

export function formatSlices020(sport: 'cricket' | 'chess'): MeasuredMetric[] {
  const row = method020(sport)
  return row.slices
    .filter((slice) => slice.name?.startsWith('Format '))
    .map((slice) =>
      measured(`Walk-forward, ${slice.name}`, slice, {
        ...REPORT_020,
        date: row.sample.checkedOn,
        detail: slice.note ?? '',
      }),
    )
}

type Compared = {
  heldOutGain: number
  v020: StudyReport
  v030: StudyReport
}

function compared(sport: 'cricket' | 'chess'): Compared {
  const root = readRepoJson<Record<'cricket' | 'chess', Compared>>(REPORT_030.file)
  return root[sport]
}

export function walkForward030(sport: 'cricket' | 'chess'): MeasuredMetric {
  const row = compared(sport).v030
  return measured('Walk-forward, engine 0.3.0-draft', row.engine, {
    ...REPORT_030,
    date: row.sample.checkedOn,
    detail: `${row.engine.note ?? ''} Sample ${row.sample.from} to ${row.sample.to}, ${row.sample.records} records.`.trim(),
  })
}

export function heldOut030(sport: 'cricket' | 'chess', version: 'v020' | 'v030'): MeasuredMetric {
  const block = compared(sport)
  const row = block[version]
  const label =
    version === 'v030'
      ? 'Held-out, engine 0.3.0-draft'
      : 'Held-out rerun, engine 0.2.0-draft on the comparison file'
  return measured(label, row.retune.defaultHeldOut, {
    ...REPORT_030,
    date: row.sample.checkedOn,
    detail: `Held-out ${row.retune.heldOutFrom} to ${row.retune.heldOutTo}. ${version === 'v030' ? `Held-out gain of 0.3.0 over 0.2.0: ${block.heldOutGain}.` : row.retune.defaultHeldOut.note ?? ''}`,
  })
}

export function coinFlip030(sport: 'cricket' | 'chess'): MeasuredMetric {
  const row = compared(sport).v030
  const coin = row.baselines.find((baseline) => baseline.name === 'Coin flip')
  if (!coin) throw new Error(`${REPORT_030.file} ${sport} 0.3.0 has no coin-flip baseline`)
  return measured('Coin-flip baseline, same 0.3.0 walk-forward matches', coin, {
    ...REPORT_030,
    date: row.sample.checkedOn,
    detail: coin.note ?? '',
  })
}

export function heldOutGain030(sport: 'cricket' | 'chess'): number {
  return compared(sport).heldOutGain
}

type LongCricket = {
  checkedOn: string
  window: { from: string; to: string }
  v020: { engine: ScoreBlock; sample: { from: string; to: string; records: number; checkedOn: string } }
}

export function longCricket020(): MeasuredMetric {
  const root = readRepoJson<{ checkedOn: string; long: { cricket: LongCricket } }>(REPORT_031.file)
  const long = root.long.cricket
  return measured('Walk-forward, engine 0.2.0-draft, longer window', long.v020.engine, {
    ...REPORT_031,
    date: root.checkedOn,
    detail: `Window ${long.window.from} to ${long.window.to}. Scored matches run from ${long.v020.sample.from} to ${long.v020.sample.to}, ${long.v020.sample.records} records. This run did not replace the champion.`,
  })
}

type ChessDates = {
  checkedOn: string
  note: string
  heldOut: { engine: ScoreBlock }
  allGames: { engine: ScoreBlock }
}

export function chessDatesRerun(): { heldOut: MeasuredMetric; allGames: MeasuredMetric } {
  const row = readRepoJson<ChessDates>(CHESS_DATES.file)
  const base = { ...CHESS_DATES, date: row.checkedOn }
  return {
    heldOut: measured('Held-out re-run on corrected game dates, engine 0.3.0-draft', row.heldOut.engine, {
      ...base,
      detail: `${row.note} This run was not promoted.`,
    }),
    allGames: measured('Walk-forward re-run on corrected game dates, engine 0.3.0-draft', row.allGames.engine, {
      ...base,
      detail: 'Same engine and published K, half-life and recent-weight. The White and slope grids were not searched again.',
    }),
  }
}

export type TrackChampion = {
  id: string
  sport: string
  version: string
  role: string
  promotedAt: string | null
  heldOut: { counted: number; accuracy: number; brier: number; logLoss: number; gain: number } | null
  windowMonths: number
  halfLifeMonths: number
  elo: { initial: number; kFactor: number; scale: number }
  deviation: { initial: number; volatility: number; tau: number; ratingPeriodDays: number }
  notes: string
}

type TrackFile = {
  updatedAt?: string
  models: Array<{
    id: string
    sport: string
    versionLabel: string
    role: string
    promotedAt?: string | null
    notes?: string
    heldOut?: TrackChampion['heldOut']
    parameters: {
      windowMonths: number
      decayHalfLifeMonths: number
      elo: TrackChampion['elo']
      uncertainty: {
        initialDeviation: number
        volatility: number
        tau: number
        ratingPeriodDays: number
      }
    }
  }>
  scoreboard?: Array<{
    modelId: string
    sport: string
    role: string
    n: number
    accuracy: number
    brier: number
    logLoss: number
  }>
}

function mapTrackModel(model: TrackFile['models'][number]): TrackChampion {
  return {
    id: model.id,
    sport: model.sport,
    version: model.versionLabel,
    role: model.role,
    promotedAt: model.promotedAt ?? null,
    heldOut: model.heldOut ?? null,
    windowMonths: model.parameters.windowMonths,
    halfLifeMonths: model.parameters.decayHalfLifeMonths,
    elo: model.parameters.elo,
    deviation: {
      initial: model.parameters.uncertainty.initialDeviation,
      volatility: model.parameters.uncertainty.volatility,
      tau: model.parameters.uncertainty.tau,
      ratingPeriodDays: model.parameters.uncertainty.ratingPeriodDays,
    },
    notes: model.notes ?? '',
  }
}

export function trackChampions(): TrackChampion[] {
  const track = readRepoJson<TrackFile>(TRACK.file)
  return track.models.filter((model) => model.role === 'champion').map(mapTrackModel)
}

export function trackForecastModels(): TrackChampion[] {
  const track = readRepoJson<TrackFile>(TRACK.file)
  return track.models.filter((model) => model.sport === 'cricket' || model.sport === 'chess').map(mapTrackModel)
}

export function lockedTrackScore(modelId: string): MeasuredMetric | null {
  const track = readRepoJson<TrackFile>(TRACK.file)
  const row = track.scoreboard?.find((item) => item.modelId === modelId && item.n > 0)
  if (!row) return null
  return measured('Scored locked forecasts on the public track', {
    counted: row.n,
    accuracy: row.accuracy,
    brier: row.brier,
    logLoss: row.logLoss,
  }, {
    ...TRACK,
    date: (track.updatedAt ?? '').slice(0, 10),
    detail: `${row.n} locked forecasts have a result. This is the live track, not the walk-forward study.`,
  })
}

export type ServiceChampion = {
  name: string
  version: string
  kind: string
  role: string
}

/** The champion row seeded in ForecastHost. The challenger is a later block and is not read here. */
export function serviceChampion(): ServiceChampion {
  const text = readRepoText(SOURCE_COMMITS.forecastHost.file)
  const match = text.match(
    /Name = "baseline-glicko2",\s*Version = "([^"]+)",\s*Kind = "([^"]+)",\s*Role = "([^"]+)",/,
  )
  if (!match) throw new Error('ForecastHost.cs does not seed baseline-glicko2 as a versioned model')
  return { name: 'baseline-glicko2', version: match[1], kind: match[2], role: match[3] }
}

export function serviceSports(): string[] {
  const text = readRepoText('services/forecast/src/BestOnThePlanet.Forecast.Core/Domain.cs')
  const block = text.match(/public enum Sport\s*\{([^}]+)\}/)
  if (!block) throw new Error('Sport enum was not found')
  return block[1]
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name.length > 0)
    .map((name) => name.toLowerCase())
}

type ServiceReport = {
  generatedAt: string
  source: string
  sports: Array<{ sport: number; model: string; metrics: { counted: number; accuracy: number; brier: number; logLoss: number } }>
}

const CALIBRATION_REPORT = {
  file: 'data/backtests/report-calibration.json',
  command: 'npm run backtest:calibration',
} as const

const CALIBRATION_LABEL: Record<string, string> = {
  champion: 'Calibration on shared matches, uncalibrated champion',
  platt: 'Calibration on shared matches, Platt scaling',
  isotonic: 'Calibration on shared matches, isotonic regression',
  temperature: 'Calibration on shared matches, temperature scaling',
}

type CalibrationMethod = {
  method: string
  n: number
  logLoss: number
  brier: number
  accuracy: number
  ece: number
  logLossGain: number | null
  meetsMargin: boolean | null
}

type CalibrationSport = {
  sport: string
  championId: string
  version: string
  classes: number
  outcomeOrder: string
  generalisation: string
  fullWalkForward: {
    counted: number
    logLoss: number
    comparedWith: { file: string; equal: boolean }
  }
  evaluation: {
    from: string | null
    to: string | null
    trainingMatchesAtFirstScore: number | null
    refitCount: number
    methods: CalibrationMethod[]
  }
}

type CalibrationFile = {
  schema: string
  generatedAt: string
  command: string
  commit: string
  promoted: boolean
  signOff: string
  sports: CalibrationSport[]
}

function calibrationFile(): CalibrationFile {
  const report = readRepoJson<CalibrationFile>(CALIBRATION_REPORT.file)
  if (report.schema !== 'calibration-challengers/1') {
    throw new Error(`${CALIBRATION_REPORT.file} has schema ${report.schema}.`)
  }
  return report
}

function calibrationSport(sport: 'cricket' | 'chess'): CalibrationSport {
  const block = calibrationFile().sports.find((entry) => entry.sport === sport)
  if (!block) throw new Error(`${CALIBRATION_REPORT.file} has no ${sport} block`)
  return block
}

export function calibrationMetrics(sport: 'cricket' | 'chess'): MeasuredMetric[] {
  const report = calibrationFile()
  const block = calibrationSport(sport)
  const date = report.generatedAt.slice(0, 10)
  return block.evaluation.methods.map((method) => {
    const label = CALIBRATION_LABEL[method.method]
    if (!label) throw new Error(`Unknown calibration method ${method.method}`)
    const row = measured(label, {
      counted: method.n,
      accuracy: method.accuracy,
      brier: method.brier,
      logLoss: method.logLoss,
    }, {
      ...CALIBRATION_REPORT,
      commit: report.commit,
      date,
      detail: `Shared matches ${block.evaluation.from} to ${block.evaluation.to}. Earlier matches before the first scored row: ${block.evaluation.trainingMatchesAtFirstScore}. Refits: ${block.evaluation.refitCount}. Full walk-forward n ${block.fullWalkForward.counted}, log loss ${JSON.stringify(block.fullWalkForward.logLoss)}, equal to ${block.fullWalkForward.comparedWith.file}: ${block.fullWalkForward.comparedWith.equal}. Unrounded file values. The champion was not changed.`,
    })
    return { ...row, unrounded: true, ece: method.ece, logLossGain: method.logLossGain, meetsMargin: method.meetsMargin }
  })
}

export function calibrationLimitation(sport: 'cricket' | 'chess'): string {
  const block = calibrationSport(sport)
  const counted = block.evaluation.methods[0]?.n ?? 0
  const met = block.evaluation.methods.filter((method) => method.meetsMargin)
  const sample = `${counted.toLocaleString('en-GB')} shared matches from ${block.evaluation.from} to ${block.evaluation.to}`
  const decision =
    met.length === 0
      ? `Platt scaling, isotonic regression and temperature scaling were fit on earlier dates only and scored on the same ${sample}. None lowered log loss by 0.01. None was promoted. A promotion would also need a sign-off from Damon.`
      : `${met.map((method) => CALIBRATION_LABEL[method.method] ?? method.method).join('; ')} lowered log loss by at least 0.01 on the same ${sample}. None was promoted. A promotion also needs a sign-off from Damon, which this run does not record.`
  return `${block.outcomeOrder} ${block.generalisation} ${decision}`
}

export type CalibrationTable = {
  generatedAt: string
  command: string
  commit: string
  sports: Array<{
    sport: string
    championId: string
    version: string
    from: string | null
    to: string | null
    methods: Array<{
      label: string
      n: number
      logLoss: number
      brier: number
      accuracy: number
      ece: number
      logLossGain: number | null
      meetsMargin: boolean | null
    }>
  }>
}

/** The same rows the forecast model card prints. Numbers are the file values. */
export function calibrationTable(): CalibrationTable {
  const report = calibrationFile()
  return {
    generatedAt: report.generatedAt,
    command: report.command,
    commit: report.commit,
    sports: report.sports.map((block) => ({
      sport: block.sport,
      championId: block.championId,
      version: block.version,
      from: block.evaluation.from,
      to: block.evaluation.to,
      methods: block.evaluation.methods.map((method) => ({
        label: CALIBRATION_LABEL[method.method] ?? method.method,
        n: method.n,
        logLoss: method.logLoss,
        brier: method.brier,
        accuracy: method.accuracy,
        ece: method.ece,
        logLossGain: method.logLossGain,
        meetsMargin: method.meetsMargin,
      })),
    })),
  }
}

export function serviceChampionMetrics(): MeasuredMetric[] {
  const sports = serviceSports()
  const report = readRepoJson<ServiceReport>(SERVICE_BACKTEST.file)
  const date = report.generatedAt.slice(0, 10)
  return sports.map((sport, index) => {
    const row = report.sports.find((entry) => entry.sport === index && entry.model === 'baseline-glicko2')
    if (!row) throw new Error(`No baseline-glicko2 row for sport ${index} (${sport})`)
    return measured(`Synthetic fixture, ${sport}, baseline-glicko2`, row.metrics, {
      ...SERVICE_BACKTEST,
      date,
      detail: `Generated ${report.generatedAt} from ${report.source}. The fixture is fictional. This is not a measurement of real ${sport}.`,
    })
  })
}
