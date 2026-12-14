import { runShadowPass } from '../lib/shadow/run'

import { flag } from './import-shared'

/** Run the shadow pass on the files on disk. Does not touch git or the track. */
async function main() {
  const summary = await runShadowPass(process.cwd(), flag('--now') ?? new Date().toISOString())
  console.log(JSON.stringify(summary))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
