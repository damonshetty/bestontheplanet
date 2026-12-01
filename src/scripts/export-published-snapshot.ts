import { writePublishedSnapshot } from '../lib/live/publish-snapshot'

const snapshot = writePublishedSnapshot(process.cwd())
console.log(`Wrote ${snapshot.upcoming.length} locked and ${snapshot.trackRecord.length} scored forecasts.`)
