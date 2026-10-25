import { evaluateResolvedFixtures, materialiseForecasts, retuneChampions } from '../lib/predictions/persist'

import { scriptPayload } from './payload'

export async function retuneDatabase(): Promise<void> {
  const payload = await scriptPayload()
  const reports = await retuneChampions(payload)
  for (const report of reports) console.log(report.summary)
  const written = await materialiseForecasts(payload)
  const evaluated = await evaluateResolvedFixtures(payload)
  console.log(`After retune: ${written.created} new predictions, ${evaluated} new evaluations. Locked rows were left as stored.`)
}
