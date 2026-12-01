import { writeFile } from 'node:fs/promises'
import path from 'node:path'

import { baselineReport, contextByMatch } from '../lib/backtests/baselines'
import { readBacktestDataset, studyPeople, toStudyResults } from '../lib/backtests/dataset'
import type { MetricRow } from '../lib/backtests/evaluate'
import { backtestHistory } from '../lib/predictions/backtest'
import { aggregateMetrics } from '../lib/predictions/metrics'
import { method030 } from '../lib/predictions/method030'
import { methods } from '../seed/methods'

/**
 * Re-run chess 0.3.0-draft on the per-game dates fixed on 2026-11-29.
 * Does not retune K / half-life / recent-weight, does not search the White/slope
 * grid, and does not overwrite data/backtests/report-0.3.1.json.
 *
 * The calendar split is the same as the 1 Nov 2026 study: train eventDate
 * <= 2025-10-27, held-out eventDate >= 2025-10-31. A fresh 25% of unique
 * dates would move the cut, because the date fix added many distinct days.
 */

const TRAIN_END = '2025-10-27'
const HELD_OUT_FROM = '2025-10-31'
const OUT = path.resolve('data/backtests/report-0.3.1-chess-dates-2026-12-01.json')
const PREVIOUS = path.resolve('data/backtests/report-0.3.1.json')

async function main() {
  const chessFile = path.resolve('data/backtests/chess.json')
  const dataset = await readBacktestDataset(chessFile)
  if (dataset.sport !== 'chess') throw new Error(`Expected chess dataset, got ${dataset.sport}`)
  const config = method030(methods.chess, 'chess')
  const results = toStudyResults(dataset.records)
  const people = studyPeople(dataset.records)
  const context = contextByMatch(dataset.records)
  const onProgress = (message: string) => console.error(message)

  const allDates = [...new Set(results.map((result) => result.eventDate))].sort()
  const trainDates = allDates.filter((date) => date <= TRAIN_END)
  const heldOutDates = allDates.filter((date) => date >= HELD_OUT_FROM)
  const heldOutDateSet = new Set(heldOutDates)
  const structuralTrainDates = new Set(trainDates)
  const between = allDates.filter((date) => date > TRAIN_END && date < HELD_OUT_FROM)
  if (between.length > 0) {
    throw new Error(`Dates sit between the stored split bounds: ${between.join(', ')}`)
  }

  onProgress(`chess dates re-run: walk-forward on ${results.length} results (${config.version})`)
  const allGames = backtestHistory({
    config,
    people,
    results,
    matchContext: context,
  })
  const allBaselines = baselineReport({ sport: 'chess', config, events: allGames.events, context })

  onProgress(
    `chess dates re-run: frozen held-out ${HELD_OUT_FROM}..${heldOutDates[heldOutDates.length - 1] ?? '?'} (${heldOutDates.length} dates)`,
  )
  const heldOut = backtestHistory({
    config,
    people,
    results,
    scoreDates: heldOutDateSet,
    matchContext: context,
    structuralTrainDates,
  })
  const heldOutBaselines = baselineReport({
    sport: 'chess',
    config,
    events: allGames.events,
    context,
    scoreDates: heldOutDateSet,
  })

  const pick = (rows: ReturnType<typeof baselineReport>, name: string) => {
    const row = rows.find((item) => item.name === name)
    if (!row) throw new Error(`Missing baseline ${name}`)
    return metric(name, row, row.note)
  }

  const previous = JSON.parse(await import('node:fs/promises').then((fs) => fs.readFile(PREVIOUS, 'utf8'))) as {
    checkedOn: string
    short: {
      chess: {
        sample: { records: number; from: string; to: string; checkedOn: string }
        engine: MetricRow
        baselines: MetricRow[]
        retune: {
          trainDates: number
          heldOutDates: number
          trainFrom: string
          trainTo: string
          heldOutFrom: string
          heldOutTo: string
          defaultHeldOut: MetricRow
          contextFit: { current: Record<string, unknown> | null }
        }
      }
    }
  }
  const prev = previous.short.chess
  const prevBaseline = (name: string) => {
    const row = prev.baselines.find((item) => item.name === name)
    if (!row) throw new Error(`Previous report missing baseline ${name}`)
    return row
  }

  const payload = {
    checkedOn: '2026-12-01',
    publication: 'backtest-only' as const,
    note:
      'Chess 0.3.0-draft re-run on per-game dates fixed on 2026-11-29. Published K 24, half-life 6 months, recent-weight 1. The White and slope grids were not searched. The calendar split matches the 1 Nov 2026 study (train to 2025-10-27, held-out from 2025-10-31). This file does not replace report-0.3.1.json.',
    heldOutGrid: 'Published K 24, half-life 6 months, recent-weight 1. The 27-point grid was not searched.',
    split: {
      rule: 'Same calendar bounds as data/backtests/report-0.3.1.json, not a fresh 25% of unique dates.',
      trainFrom: trainDates[0] ?? null,
      trainTo: trainDates[trainDates.length - 1] ?? null,
      trainDates: trainDates.length,
      heldOutFrom: heldOutDates[0] ?? null,
      heldOutTo: heldOutDates[heldOutDates.length - 1] ?? null,
      heldOutDates: heldOutDates.length,
      previous: {
        checkedOn: previous.checkedOn,
        trainFrom: prev.retune.trainFrom,
        trainTo: prev.retune.trainTo,
        trainDates: prev.retune.trainDates,
        heldOutFrom: prev.retune.heldOutFrom,
        heldOutTo: prev.retune.heldOutTo,
        heldOutDates: prev.retune.heldOutDates,
      },
    },
    sample: {
      records: dataset.records.length,
      from: dataset.window.from,
      to: dataset.window.to,
      checkedOn: dataset.checkedOn,
      sourceIndexUrl: dataset.licence.sourceIndexUrl,
      licence: dataset.licence.credit,
    },
    allGames: {
      engine: metric('Engine 0.3.0-draft', allGames, engineNote()),
      baselines: {
        coinFlip: pick(allBaselines, 'Coin flip'),
        drawRate: pick(allBaselines, 'Draw-rate'),
        fideLogistic: pick(allBaselines, 'FIDE logistic'),
      },
      allBaselines: allBaselines.map((row) => metric(row.name, row, row.note)),
      contextFit: allGames.contextFit ?? null,
    },
    heldOut: {
      engine: metric(
        'Default held-out',
        heldOut,
        'Published K, half-life and recent-weight factor. Structural White offset and draw slope are frozen on the training prefix.',
      ),
      baselines: {
        coinFlip: pick(heldOutBaselines, 'Coin flip'),
        drawRate: pick(heldOutBaselines, 'Draw-rate'),
        fideLogistic: pick(heldOutBaselines, 'FIDE logistic'),
      },
      allBaselines: heldOutBaselines.map((row) => metric(row.name, row, row.note)),
      contextFit: heldOut.contextFit ?? null,
    },
    previous: {
      source: 'data/backtests/report-0.3.1.json',
      checkedOn: previous.checkedOn,
      sampleCheckedOn: prev.sample.checkedOn,
      allGames: {
        engine: prev.engine,
        baselines: {
          coinFlip: prevBaseline('Coin flip'),
          drawRate: prevBaseline('Draw-rate'),
          fideLogistic: prevBaseline('FIDE logistic'),
        },
      },
      heldOut: {
        engine: prev.retune.defaultHeldOut,
        contextFit: prev.retune.contextFit?.current ?? null,
      },
    },
  }

  await writeFile(OUT, `${JSON.stringify(payload, null, 2)}\n`)
  console.log(`Wrote ${OUT}`)
  const brief = {
    allGames: side(payload.allGames.engine, payload.allGames.baselines),
    heldOut: side(payload.heldOut.engine, payload.heldOut.baselines),
    previousAllGames: side(payload.previous.allGames.engine, payload.previous.allGames.baselines),
    previousHeldOut: {
      engine: slim(payload.previous.heldOut.engine),
      baselines: 'not stored for the held-out slice in report-0.3.1.json',
    },
  }
  console.log(JSON.stringify(brief, null, 2))
}

function engineNote(): string {
  return 'Walk-forward 0.3.0-draft on per-game dates rechecked on 2026-11-29. White’s offset and the draw curve use only earlier games. The cold start is the published classical ν. The White and slope grids were not searched again.'
}

function metric(
  name: string,
  row: { counted: number; accuracy: number | null; brier: number | null; logLoss: number | null },
  note?: string,
): MetricRow {
  return { name, counted: row.counted, accuracy: row.accuracy, brier: row.brier, logLoss: row.logLoss, note }
}

function slim(row: MetricRow) {
  return { n: row.counted, accuracy: row.accuracy, brier: row.brier, logLoss: row.logLoss }
}

function side(
  engine: MetricRow,
  baselines: { coinFlip: MetricRow; drawRate: MetricRow; fideLogistic: MetricRow },
) {
  return {
    engine: slim(engine),
    coinFlip: slim(baselines.coinFlip),
    drawRate: slim(baselines.drawRate),
    fideLogistic: slim(baselines.fideLogistic),
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error)
  process.exit(1)
})
