import 'dotenv/config'

import { db } from '../lib/data'
import { dueForDeletion, REJECTED_RETENTION } from '../lib/intake/validate'

/** Lists rejected submissions past the retention period. Deletes only with --apply. Period is a placeholder: [RETENTION TBC]. */
async function main() {
  const apply = process.argv.includes('--apply')
  const payload = await db()
  const found = await payload.find({ collection: 'result-submissions', where: { status: { equals: 'rejected' } }, limit: 1000, depth: 0, overrideAccess: true })
  const due = dueForDeletion(found.docs.map((d) => ({ id: d.id, status: String(d.status), updatedAt: String(d.updatedAt) })), Date.now())
  console.log(`${due.length} rejected submission(s) older than ${REJECTED_RETENTION.days} days ${REJECTED_RETENTION.label}.${apply ? '' : ' Dry run: nothing deleted. Add --apply to delete.'}`)
  if (apply) for (const row of due) await payload.delete({ collection: 'result-submissions', id: row.id, overrideAccess: true })
  process.exit(0)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
