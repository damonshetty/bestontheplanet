import { evaluateResolvedFixtures, materialiseForecasts } from '../lib/predictions/persist'

import { scriptPayload } from './payload'

async function main() {
  const payload = await scriptPayload()
  const written = await materialiseForecasts(payload)
  const evaluated = await evaluateResolvedFixtures(payload)
  console.log(`Predictions created ${written.created}, skipped ${written.skipped}. Evaluations written ${evaluated}.`)
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
