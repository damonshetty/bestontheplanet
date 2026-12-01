import { runLiveJob } from '../lib/live/job'

import { flag } from './import-shared'

/**
 * Daily private forecast job. Cron example is in docs/live/schedule.md.
 * Pass --skip-import, --skip-discover or --skip-retune only when replaying a step.
 */
runLiveJob({
  now: flag('--now') ?? new Date().toISOString(),
  skipImport: process.argv.includes('--skip-import'),
  skipDiscover: process.argv.includes('--skip-discover'),
  skipRetune: process.argv.includes('--skip-retune'),
}).catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
