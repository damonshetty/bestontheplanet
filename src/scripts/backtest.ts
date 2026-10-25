import { flag } from './import-shared'

/**
 * `npm run backtest` scores the public database (fictional demonstration).
 * `npm run backtest -- --dataset data/backtests/cricket.json` scores an offline
 * backtest file and does not open Payload or the public tables.
 */
async function main() {
  const dataset = flag('--dataset')
  if (dataset) {
    const { runDatasetCli } = await import('../lib/backtests/cli')
    await runDatasetCli(dataset, { retune: false, chart: false })
    return
  }
  const { backtestDatabase } = await import('./backtest-db')
  await backtestDatabase()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
