import { writeFile } from 'node:fs/promises'
import path from 'node:path'

import { runDatasetCli } from '../lib/backtests/cli'

/**
 * Walk-forward, baselines, held-out retune, and one calibration chart per sport.
 * Reads only data/backtests. Does not open the public database.
 */
async function main() {
  const files = [path.resolve('data/backtests/cricket.json'), path.resolve('data/backtests/chess.json')]
  const reports = []
  for (const file of files) {
    reports.push(await runDatasetCli(file, { retune: true, chart: true, backtest: false }))
  }
  const out = path.resolve('data/backtests/report.json')
  await writeFile(out, `${JSON.stringify(reports, null, 2)}\n`)
  for (const report of reports) {
    const tuned = report.retune
    console.log(
      [
        report.sport,
        `n=${report.engine.counted}`,
        `accuracy=${fmt(report.engine.accuracy)}`,
        `brier=${fmt(report.engine.brier)}`,
        `logLoss=${fmt(report.engine.logLoss)}`,
        tuned
          ? `tunedBeatsDefault=${tuned.improved} gain=${fmt(tuned.gain)} promote=${tuned.promotionAllowed}`
          : 'retune=skipped',
      ].join(' '),
    )
  }
  console.log(`Wrote ${out}`)
}

function fmt(value: number | null): string {
  return value == null ? 'n/a' : value.toFixed(4)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
