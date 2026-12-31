import { runAccuracyResearch } from '../lib/research/accuracy'

/**
 * Offline accuracy research. Does not edit data/live/track.json, does not
 * change the live champion, and does not rewrite locked probabilities.
 */
async function main(): Promise<void> {
  const report = await runAccuracyResearch(process.cwd())
  console.log(`wrote data/research/accuracy-2026-12.json at ${report.generatedAt}`)
  console.log('cricket live December', JSON.stringify((report.cricket as { liveDecember: unknown }).liveDecember, null, 2))
  console.log('rounds:')
  for (const round of report.rounds) {
    console.log(
      [
        round.sport,
        round.round,
        round.kept ? 'KEEP' : 'DROP',
        `n=${round.heldOutN}`,
        `cand LL ${round.candidate.logLoss?.toFixed(4)}`,
        `champ LL ${round.champion.logLoss?.toFixed(4)}`,
        `base LL ${round.baseline.logLoss?.toFixed(4)}`,
        round.change,
      ].join(' | '),
    )
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
