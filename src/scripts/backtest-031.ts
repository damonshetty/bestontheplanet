import { access } from 'node:fs/promises'
import path from 'node:path'

import { readBacktestDataset } from '../lib/backtests/dataset'
import { evaluateDataset, type StudyReport } from '../lib/backtests/evaluate'
import { method030, method031, type Cricket031Kind } from '../lib/predictions/method030'
import { methods } from '../seed/methods'

/**
 * Study-only comparison. Reads data/backtests. Does not open Payload,
 * does not edit data/live/track.json, and does not overwrite report-0.3.json.
 *
 * Held-out scores use the published K 24, half-life 6 and recent-weight 1.
 * The 27-point K grid is not searched again here.
 */
const PUBLISHED = { kFactor: [24], decayHalfLifeMonths: [6], recentWeightFactor: [1] }
const OUT = path.resolve('data/backtests/report-0.3.1.json')

async function main() {
  const reference = await readReference()
  const cricketFile = path.resolve('data/backtests/cricket.json')
  const chessFile = path.resolve('data/backtests/chess.json')
  const cricket = await readBacktestDataset(cricketFile)
  const chess = await readBacktestDataset(chessFile)
  const onProgress = (message: string) => console.error(message)
  const kinds: Cricket031Kind[] = ['level', 'gap', 'venue']
  const cricketStudies: Record<string, ReturnType<typeof summarise>> = {}
  for (const kind of kinds) {
    console.error(`cricket 0.3.1 ${kind}`)
    const report = await evaluateDataset(cricket, method031(methods.cricket, kind), {
      grid: PUBLISHED,
      onProgress,
    })
    cricketStudies[kind] = summarise(report)
  }
  console.error('chess 0.3.0 widened grid')
  const chessReport = await evaluateDataset(chess, method030(methods.chess, 'chess'), {
    grid: PUBLISHED,
    onProgress,
  })
  const long = {
    cricket: await longSport('cricket', path.resolve('data/backtests/cricket-long.json')),
    chess: await longSport('chess', path.resolve('data/backtests/chess-long.json')),
  }
  const payload = {
    checkedOn: new Date().toISOString().slice(0, 10),
    publication: 'backtest-only',
    heldOutGrid: 'Published K 24, half-life 6 months, recent-weight 1. The 27-point grid was not searched.',
    reference,
    short: { cricket: cricketStudies, chess: summarise(chessReport) },
    long,
  }
  const { writeFile } = await import('node:fs/promises')
  await writeFile(OUT, `${JSON.stringify(payload, null, 2)}\n`)
  console.log(`Wrote ${OUT}`)
  console.log(JSON.stringify(brief(payload), null, 2))
}

async function longSport(sport: 'cricket' | 'chess', file: string) {
  try {
    await access(file)
  } catch {
    return { file, available: false as const }
  }
  let dataset: Awaited<ReturnType<typeof readBacktestDataset>>
  try {
    dataset = await readBacktestDataset(file)
  } catch (error) {
    return {
      file,
      available: false as const,
      error: error instanceof Error ? error.message : 'Could not read the long-window file.',
    }
  }
  const onProgress = (message: string) => console.error(message)
  console.error(`${sport} long 0.2.0`)
  const v020 = await evaluateDataset(dataset, methods[sport], { retune: false, onProgress })
  console.error(`${sport} long 0.3.0`)
  const v030 = await evaluateDataset(dataset, method030(methods[sport], sport), { retune: false, onProgress })
  const gap =
    sport === 'cricket'
      ? summarise(
          await evaluateDataset(dataset, method031(methods.cricket, 'gap'), {
            retune: false,
            onProgress: (message) => console.error(`cricket long gap: ${message}`),
          }),
        )
      : null
  return {
    file,
    available: true as const,
    window: dataset.window,
    checkedOn: dataset.checkedOn,
    records: dataset.records.length,
    v020: summarise(v020),
    v030: summarise(v030),
    gap,
  }
}

function summarise(report: StudyReport) {
  return {
    methodology: report.methodology,
    sample: report.sample,
    engine: report.engine,
    decisive: report.decisive,
    baselines: report.baselines,
    slices: report.slices,
    years: report.years,
    yearsDecisive: report.yearsDecisive,
    testDraw: report.testDraw,
    contextFit: report.contextFit,
    retune: report.retune
      ? {
          trainDates: report.retune.trainDates,
          heldOutDates: report.retune.heldOutDates,
          trainFrom: report.retune.trainFrom,
          trainTo: report.retune.trainTo,
          heldOutFrom: report.retune.heldOutFrom,
          heldOutTo: report.retune.heldOutTo,
          defaultHeldOut: report.retune.defaultHeldOut,
          contextFit: report.retune.contextFit,
        }
      : null,
  }
}

async function readReference() {
  try {
    const { readFile } = await import('node:fs/promises')
    const raw = JSON.parse(await readFile(path.resolve('data/backtests/report-0.3.json'), 'utf8')) as {
      cricket?: { v020?: StudyReport; v030?: StudyReport; heldOutGain?: number | null }
      chess?: { v020?: StudyReport; v030?: StudyReport; heldOutGain?: number | null }
    }
    return {
      source: 'data/backtests/report-0.3.json',
      note: 'October 2026 study. Chess in that file used the narrower White and slope grids.',
      cricket: raw.cricket ? side(raw.cricket) : null,
      chess: raw.chess ? side(raw.chess) : null,
    }
  } catch {
    return { source: 'data/backtests/report-0.3.json', missing: true }
  }
}

function side(row: { v020?: StudyReport; v030?: StudyReport; heldOutGain?: number | null }) {
  return {
    heldOutGain: row.heldOutGain ?? null,
    v020: row.v020 ? summarise(row.v020) : null,
    v030: row.v030 ? summarise(row.v030) : null,
  }
}

function brief(payload: {
  short: { cricket: Record<string, ReturnType<typeof summarise>>; chess: ReturnType<typeof summarise> }
  long: { cricket: { available: boolean }; chess: { available: boolean } }
}) {
  const line = (row: ReturnType<typeof summarise> | undefined) =>
    row
      ? {
          n: row.engine.counted,
          accuracy: row.engine.accuracy,
          brier: row.engine.brier,
          logLoss: row.engine.logLoss,
          heldOutN: row.retune?.defaultHeldOut.counted ?? null,
          heldOutLogLoss: row.retune?.defaultHeldOut.logLoss ?? null,
          heldOutBrier: row.retune?.defaultHeldOut.brier ?? null,
          heldOutAccuracy: row.retune?.defaultHeldOut.accuracy ?? null,
          testDraw: row.testDraw,
          fit: row.contextFit,
          heldOutFit: row.retune?.contextFit?.current ?? null,
          period: row.retune
            ? `${row.retune.trainFrom}..${row.retune.trainTo} / ${row.retune.heldOutFrom}..${row.retune.heldOutTo}`
            : null,
        }
      : null
  return {
    cricket: Object.fromEntries(Object.entries(payload.short.cricket).map(([kind, row]) => [kind, line(row)])),
    chess: line(payload.short.chess),
    long: payload.long,
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error)
  process.exit(1)
})
