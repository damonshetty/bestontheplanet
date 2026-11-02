import { recomputeCategory } from '../lib/recompute'
import { categoryCopy } from '../seed/methods'

import { scriptPayload } from './payload'
import { ukToday } from '../lib/format'

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  if (index === -1) return undefined
  return process.argv[index + 1]
}

async function main() {
  const payload = await scriptPayload()
  const kind = process.argv.includes('--weekly') ? 'weekly' : 'recompute'
  const asOf = arg('--as-of') ?? ukToday()
  const category = arg('--category')
  const all = process.argv.includes('--all')
  if (!category && !all) {
    throw new Error('Pass --category snooker or --all. Optional: --weekly, --as-of YYYY-MM-DD.')
  }
  const slugs = all ? Object.keys(categoryCopy) : [category as string]
  for (const slug of slugs) {
    const result = await recomputeCategory(payload, { categorySlug: slug, asOf, kind })
    console.log(
      `${slug}: wrote ${kind} snapshot ${result.id} as of ${asOf}. ${result.ranked} ranked, ${result.provisional} provisional. Fingerprint ${result.fingerprint.slice(0, 12)}.`,
    )
  }
  const { syncQuizQuestions } = await import('../lib/play/quiz-store')
  const quiz = await syncQuizQuestions(payload)
  console.log(`Synced ${quiz.written} quiz questions. ${quiz.skipped} editor-locked rows were left alone.`)
  process.exit(0)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
