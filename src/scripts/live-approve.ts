import path from 'node:path'

import { approveTrack, readTrack, writeTrack } from '../lib/live/store'

import { flag } from './import-shared'

const TRACK = path.resolve('data/live/track.json')

/**
 * Records owner approval on the private track.
 * publicSite stays false and noindex stays on. This command does not publish a page.
 */
async function main() {
  const now = new Date().toISOString()
  const track = await readTrack(TRACK, now)
  const note = flag('--note') ?? 'Owner approved the private track. It is still withheld from the public site.'
  const approved = approveTrack(track, { at: now, note })
  await writeTrack(TRACK, approved)
  console.log(
    JSON.stringify({
      ownerApproved: approved.ownerApproved,
      approvedAt: approved.approvedAt,
      publicSite: approved.publicSite,
      noindex: approved.noindex,
    }),
  )
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
