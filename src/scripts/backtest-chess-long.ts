import path from 'node:path'

import { readBacktestDataset } from '../lib/backtests/dataset'
import { evaluateDataset, type StudyReport } from '../lib/backtests/evaluate'
import { method030 } from '../lib/predictions/method030'
import { methods } from '../seed/methods'

/**
 * Walk-forward only, on data/backtests/chess-long.json.
 * Does not open Payload and does not edit the live track.
 * The K / half-life / recent-weight grid is not searched.
 */
async function main() {
  const file = path.resolve('data/backtests/chess-long.json')
  const dataset = await readBacktestDataset(file)
  const onProgress = (message: string) => console.error(message)
  console.error('chess long 0.2.0')
  const v020 = await evaluateDataset(dataset, methods.chess, { retune: false, onProgress })
  console.error('chess long 0.3.0')
  const v030 = await evaluateDataset(dataset, method030(methods.chess, 'chess'), { retune: false, onProgress })
  const out = path.resolve('data/backtests/report-chess-long.json')
  const { writeFile } = await import('node:fs/promises')
  await writeFile(
    out,
    `${JSON.stringify({ checkedOn: new Date().toISOString().slice(0, 10), v020: pick(v020), v030: pick(v030) }, null, 2)}\n`,
  )
  console.log(`Wrote ${out}`)
}

function pick(report: StudyReport) {
  return {
    methodology: report.methodology,
    sample: report.sample,
    engine: report.engine,
    years: report.years,
    contextFit: report.contextFit,
    baselines: report.baselines.map((row) => ({
      name: row.name,
      counted: row.counted,
      accuracy: row.accuracy,
      brier: row.brier,
      logLoss: row.logLoss,
    })),
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error)
  process.exit(1)
})
