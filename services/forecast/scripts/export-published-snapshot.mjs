/**
 * Writes services/forecast/snapshot/public.json from the locked track.
 * The writer is src/lib/live/publish-snapshot.ts. This file only starts it.
 *
 * Run from the repo root:
 *   node services/forecast/scripts/export-published-snapshot.mjs
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const result = spawnSync(path.join(root, 'node_modules/.bin/tsx'), ['src/scripts/export-published-snapshot.ts'], {
  cwd: root,
  stdio: 'inherit',
})
process.exit(result.status === null ? 1 : result.status)
