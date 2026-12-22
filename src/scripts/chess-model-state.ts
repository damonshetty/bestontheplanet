import { refreshChessModelState } from '../lib/live/chess-model-state'

/**
 * Rebuild saved chess model state. Batch-fit challengers are trained on the
 * held-out training prefix only. This does not edit track.json or locked forecasts.
 *
 * `npm run chess:state` rebuilds the files.
 * `npm run chess:state -- --incremental` updates Elo and Glicko-2 and leaves
 * the batch-fit weights unchanged.
 */

async function main(): Promise<void> {
  await refreshChessModelState(process.cwd(), { incremental: process.argv.includes('--incremental') })
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
