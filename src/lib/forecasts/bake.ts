import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * Builds the published forecast snapshot from files already in the repo:
 * the walk-forward reports, the locked forecast track and the FIDE list header.
 * Nothing here is computed afresh. Every figure is copied from those files, so a
 * page can only show a number a stored report already holds. Run with
 * `npm run bake:forecasts`; a test fails when the committed snapshot drifts.
 */

type Score = { name?: string; counted: number; accuracy: number | null; brier: number | null; logLoss: number | null; note?: string }
type Bucket = { label: string; lower: number; upper: number; count: number; meanPredicted?: number | null; observed?: number | null }
type Sample = {
  records: number
  scoreable: number
  people: number
  from: string
  to: string
  excluded: Record<string, number>
  checkedOn: string
  sourceIndexUrl: string
  licence: string
}
type Retune = {
  grid?: { kFactor: number[]; decayHalfLifeMonths: number[]; recentWeightFactor: number[] }
  trainDates: number
  heldOutDates: number
  trainFrom: string
  trainTo: string
  heldOutFrom: string
  heldOutTo: string
  defaultHeldOut: Score
  tunedHeldOut?: Score
  tunedTrain?: Score
  candidate?: { kFactor: number; decayHalfLifeMonths: number; recentWeightFactor: number }
  improved?: boolean
  gain?: number
  promotionAllowed?: boolean
  contextFit?: { current?: Record<string, unknown> } | null
}
type SportReport = {
  sport: string
  methodology: string
  sample: Sample
  engine: Score
  baselines: Score[]
  calibration: Bucket[]
  retune: Retune
  contextFit?: Record<string, unknown> | null
  testDraw?: { matches: number; draws: number; meanPredicted: number; observed: number }
}

const score = (row: Score) => ({
  name: row.name ?? '',
  counted: row.counted,
  accuracy: row.accuracy,
  brier: row.brier,
  logLoss: row.logLoss,
  note: row.note ?? '',
})

const buckets = (rows: Bucket[]) =>
  rows
    .filter((row) => row.count > 0)
    .map((row) => ({
      label: row.label,
      lower: row.lower,
      upper: row.upper,
      count: row.count,
      meanPredicted: row.meanPredicted ?? null,
      observed: row.observed ?? null,
    }))

const split = (retune: Retune) => ({
  trainDates: retune.trainDates,
  heldOutDates: retune.heldOutDates,
  trainFrom: retune.trainFrom,
  trainTo: retune.trainTo,
  heldOutFrom: retune.heldOutFrom,
  heldOutTo: retune.heldOutTo,
})

function read<T>(root: string, file: string): T {
  return JSON.parse(readFileSync(path.join(root, file), 'utf8')) as T
}

export function bakeForecastSnapshot(root = process.cwd()) {
  const report = read<SportReport[]>(root, 'data/backtests/report.json')
  const r030 = read<Record<'cricket' | 'chess', { v020: SportReport; v030: SportReport; heldOutGain: number }>>(
    root,
    'data/backtests/report-0.3.json',
  )
  const r031 = read<{
    checkedOn: string
    heldOutGrid: string
    short: { cricket: Record<'level' | 'gap' | 'venue', SportReport>; chess: SportReport }
    long: { cricket: { checkedOn: string; records: number; v020: SportReport; v030: SportReport; gap: SportReport } }
  }>(root, 'data/backtests/report-0.3.1.json')
  const track = read<{
    updatedAt: string
    fixtures: {
      id: string
      name: string
      eventName: string
      cricketFormat?: string | null
      venue?: string | null
      city?: string | null
      startsAt: string
      sourceUrl: string
      credit?: string | null
      checkedOn: string
      resultId: string | null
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
      fixtureId: string
      actualId: string
      correct: boolean
      brier: number
      logLoss: number
      favouriteId: string
    }[]
    scoreboard: {
      sport: string
      role: string
      n: number
      accuracy: number | null
      brier: number | null
      logLoss: number | null
    }[]
    models: {
      id: string
      sport: string
      versionLabel: string
      role: string
      promotedAt: string | null
      heldOut?: { counted: number; accuracy: number; brier: number; logLoss: number; gain: number } | null
      parameters: {
        windowMonths: number
        decayHalfLifeMonths: number
        elo: { initial: number; kFactor: number; scale: number }
        uncertainty: { initialDeviation: number; volatility: number; tau: number; ratingPeriodDays: number }
        forecast: Record<string, unknown>
      }
    }[]
  }>(root, 'data/live/track.json')
  const chessFile = read<{ checkedOn: string }>(root, 'data/backtests/chess.json')
  const fide = read<{ listMonth: string; publishedOn: string; body: string; sourcePage: string; activePlayers: number }>(
    root,
    'data/official-ranks/fide-standard.json',
  )

  const chessDates = read<{
    checkedOn: string
    note: string
    split: {
      rule: string
      trainFrom: string
      trainTo: string
      trainDates: number
      heldOutFrom: string
      heldOutTo: string
      heldOutDates: number
    }
    sample: { records: number; from: string; to: string; checkedOn: string }
    allGames: {
      engine: Score
      baselines: { coinFlip: Score; drawRate: Score; fideLogistic: Score }
    }
    heldOut: {
      engine: Score
      baselines: { coinFlip: Score; drawRate: Score; fideLogistic: Score }
      contextFit: Record<string, unknown> | null
    }
    previous: {
      checkedOn: string
      allGames: { engine: Score; baselines: { coinFlip: Score; drawRate: Score; fideLogistic: Score } }
      heldOut: { engine: Score }
    }
  }>(root, 'data/backtests/report-0.3.1-chess-dates-2026-12-01.json')

  const bySport = (sport: string) => {
    const row = report.find((entry) => entry.sport === sport)
    if (!row) throw new Error(`report.json has no ${sport} row`)
    return row
  }

  const walkForward = (row: SportReport) => ({
    methodology: row.methodology,
    sample: row.sample,
    engine: score(row.engine),
    baselines: row.baselines.map(score),
    calibration: buckets(row.calibration),
    retune: {
      ...split(row.retune),
      grid: row.retune.grid ?? null,
      defaultHeldOut: score(row.retune.defaultHeldOut),
      tunedHeldOut: row.retune.tunedHeldOut ? score(row.retune.tunedHeldOut) : null,
      candidate: row.retune.candidate ?? null,
      gain: row.retune.gain ?? null,
      promotionAllowed: row.retune.promotionAllowed ?? null,
    },
  })

  const fixtures = new Map(track.fixtures.map((fixture) => [fixture.id, fixture]))
  const evaluations = new Map(track.evaluations.map((evaluation) => [evaluation.predictionId, evaluation]))
  // Public pages show the 26 forecasts locked on 25 Oct 2026, which is the set already
  // published and now scored. Later private locks stay in data/live/track.json.
  const locked = track.predictions
    .filter((prediction) => prediction.locked && prediction.lockedAt.startsWith('2026-10-25'))
    .map((prediction) => {
      const fixture = fixtures.get(prediction.fixtureId)
      if (!fixture) throw new Error(`no fixture for ${prediction.id}`)
      const evaluation = evaluations.get(prediction.id)
      return {
        id: prediction.id,
        sport: prediction.sport,
        fixture: fixture.name,
        event: fixture.eventName,
        format: fixture.cricketFormat ?? null,
        venue: [fixture.venue, fixture.city].filter(Boolean).join(', ') || null,
        startsAt: prediction.startsAt,
        lockedAt: prediction.lockedAt,
        model: prediction.modelId,
        modelVersion: prediction.modelVersion,
        probabilities: prediction.probabilities,
        fixtureSource: fixture.sourceUrl,
        fixtureCredit: fixture.credit ?? null,
        fixtureCheckedOn: fixture.checkedOn,
        resultRecorded: fixture.resultId !== null,
        evaluation: evaluation
          ? {
              actualId: evaluation.actualId,
              correct: evaluation.correct,
              brier: evaluation.brier,
              logLoss: evaluation.logLoss,
              favouriteId: evaluation.favouriteId,
            }
          : null,
      }
    })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.fixture.localeCompare(b.fixture))

  const short = r031.short
  return {
    schema: 'botp-forecast-public/1',
    files: [
      'data/backtests/report.json',
      'data/backtests/report-0.3.json',
      'data/backtests/report-0.3.1.json',
      'data/backtests/report-0.3.1-chess-dates-2026-12-01.json',
      'data/live/track.json',
      'docs/backtests/real-data-2026-10.md',
      'docs/backtests/method-0.3.0-2026-10.md',
      'docs/backtests/method-0.3.1-2026-11.md',
      'docs/backtests/method-0.3.1-chess-dates-2026-12-01.md',
      'docs/methodology/changelog.md',
    ],
    checked: {
      report020: bySport('cricket').sample.checkedOn,
      report030: r030.cricket.v030.sample.checkedOn,
      report031: r031.checkedOn,
      trackUpdatedAt: track.updatedAt,
      chessDatesFixedOn: chessFile.checkedOn,
      chessDatesRerunOn: chessDates.checkedOn,
    },
    fide: {
      body: fide.body,
      listMonth: fide.listMonth,
      publishedOn: fide.publishedOn,
      sourcePage: fide.sourcePage,
      activePlayers: fide.activePlayers,
    },
    walkForward020: { cricket: walkForward(bySport('cricket')), chess: walkForward(bySport('chess')) },
    study030: (['cricket', 'chess'] as const).reduce(
      (out, sport) => {
        const entry = r030[sport]
        out[sport] = {
          heldOutGain: entry.heldOutGain,
          split: split(entry.v030.retune),
          v020HeldOut: score(entry.v020.retune.defaultHeldOut),
          v030HeldOut: score(entry.v030.retune.defaultHeldOut),
          v030WalkForward: score(entry.v030.engine),
          frozenFit: entry.v030.retune.contextFit?.current ?? null,
          v030Calibration: buckets(entry.v030.calibration),
        }
        return out
      },
      {} as Record<
        'cricket' | 'chess',
        {
          heldOutGain: number
          split: ReturnType<typeof split>
          v020HeldOut: ReturnType<typeof score>
          v030HeldOut: ReturnType<typeof score>
          v030WalkForward: ReturnType<typeof score>
          frozenFit: Record<string, unknown> | null
          v030Calibration: ReturnType<typeof buckets>
        }
      >,
    ),
    study031: {
      checkedOn: r031.checkedOn,
      grid: r031.heldOutGrid,
      cricketLevelHeldOut: score(short.cricket.level.retune.defaultHeldOut),
      cricketFrozenFit: short.cricket.level.retune.contextFit?.current ?? null,
      cricketTestDraw: short.cricket.level.testDraw ?? null,
      chessWideHeldOut: score(short.chess.retune.defaultHeldOut),
      chessWideFrozenFit: short.chess.retune.contextFit?.current ?? null,
      longCricket: {
        checkedOn: r031.long.cricket.checkedOn,
        sample: r031.long.cricket.v020.sample,
        v020: score(r031.long.cricket.v020.engine),
        v030: score(r031.long.cricket.v030.engine),
        gap: score(r031.long.cricket.gap.engine),
      },
    },
    models: track.models.map((model) => ({
      id: model.id,
      sport: model.sport,
      version: model.versionLabel,
      role: model.role,
      promotedAt: model.promotedAt,
      heldOut: model.heldOut
        ? {
            counted: model.heldOut.counted,
            accuracy: model.heldOut.accuracy,
            brier: model.heldOut.brier,
            logLoss: model.heldOut.logLoss,
            gain: model.heldOut.gain,
          }
        : null,
      windowMonths: model.parameters.windowMonths,
      halfLifeMonths: model.parameters.decayHalfLifeMonths,
      elo: model.parameters.elo,
      deviation: {
        initial: model.parameters.uncertainty.initialDeviation,
        volatility: model.parameters.uncertainty.volatility,
        tau: model.parameters.uncertainty.tau,
        ratingPeriodDays: model.parameters.uncertainty.ratingPeriodDays,
      },
      chessContext: model.parameters.forecast.chessContext === true,
      cricketContext: model.parameters.forecast.cricketContext === true,
    })),
    chessDatesRerun: {
      checkedOn: chessDates.checkedOn,
      note: chessDates.note,
      split: chessDates.split,
      sample: chessDates.sample,
      allGames: {
        engine: score(chessDates.allGames.engine),
        coinFlip: score(chessDates.allGames.baselines.coinFlip),
        drawRate: score(chessDates.allGames.baselines.drawRate),
        fideLogistic: score(chessDates.allGames.baselines.fideLogistic),
      },
      heldOut: {
        engine: score(chessDates.heldOut.engine),
        coinFlip: score(chessDates.heldOut.baselines.coinFlip),
        drawRate: score(chessDates.heldOut.baselines.drawRate),
        fideLogistic: score(chessDates.heldOut.baselines.fideLogistic),
        contextFit: chessDates.heldOut.contextFit,
      },
      previous: {
        checkedOn: chessDates.previous.checkedOn,
        allGames: {
          engine: score(chessDates.previous.allGames.engine),
          coinFlip: score(chessDates.previous.allGames.baselines.coinFlip),
          drawRate: score(chessDates.previous.allGames.baselines.drawRate),
          fideLogistic: score(chessDates.previous.allGames.baselines.fideLogistic),
        },
        heldOut: { engine: score(chessDates.previous.heldOut.engine) },
      },
    },
    locked,
    scored: locked.filter((row) => row.evaluation).length,
    trackRecord: {
      locked: locked.length,
      scored: locked.filter((row) => row.evaluation).length,
      favouritesWon: locked.filter((row) => Boolean(row.evaluation && row.evaluation.favouriteId === row.evaluation.actualId)).length,
      cricket: (() => {
        const row = track.scoreboard.find((item) => item.sport === 'cricket' && item.n > 0)
        return row
          ? { n: row.n, accuracy: row.accuracy, brier: row.brier, logLoss: row.logLoss }
          : null
      })(),
    },
  }
}

export type ForecastSnapshot = ReturnType<typeof bakeForecastSnapshot>
