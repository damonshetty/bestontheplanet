import { backtestHistory } from '../lib/predictions/backtest'
import { loadCategoryBundle } from '../lib/predictions/persist'

import { scriptPayload } from './payload'

async function main() {
  const payload = await scriptPayload()
  const categories = await payload.find({
    collection: 'categories',
    where: { kind: { equals: 'ranking' } },
    limit: 50,
    depth: 0,
    pagination: false,
    overrideAccess: true,
  })
  const reports = []
  for (const category of categories.docs) {
    const bundle = await loadCategoryBundle(payload, category.id)
    if (!bundle) continue
    const report = backtestHistory({ config: bundle.config, people: bundle.enginePeople, results: bundle.results })
    reports.push({
      category: bundle.slug,
      model: bundle.config.version,
      counted: report.counted,
      skipped: report.skipped,
      accuracy: report.accuracy,
      brier: report.brier,
      logLoss: report.logLoss,
      calibration: report.calibration.filter((bucket) => bucket.count > 0),
    })
  }
  console.log(JSON.stringify(reports, null, 2))
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
