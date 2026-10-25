import { flag } from './import-shared'

/**
 * `npm run retune` fits the public demonstration and may register a champion model.
 * `npm run retune -- --dataset data/backtests/chess.json` fits the offline file only.
 * It does not write a model, a methodology version, or a public result.
 */
async function main() {
  const dataset = flag('--dataset')
  if (dataset) {
    const { runDatasetCli } = await import('../lib/backtests/cli')
    await runDatasetCli(dataset, { retune: true, chart: false, backtest: false })
    return
  }
  const { retuneDatabase } = await import('./retune-db')
  await retuneDatabase()
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
