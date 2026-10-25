import { evaluateResolvedFixtures, materialiseForecasts, retuneChampions } from '../lib/predictions/persist'

import { scriptPayload } from './payload'

async function main() {
  const payload = await scriptPayload()
  const reports = await retuneChampions(payload)
  for (const report of reports) console.log(report.summary)
  const written = await materialiseForecasts(payload)
  const evaluated = await evaluateResolvedFixtures(payload)
  console.log(`After retune: ${written.created} new predictions, ${evaluated} new evaluations. Locked rows were left as stored.`)
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
