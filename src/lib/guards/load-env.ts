import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { parse } from 'dotenv'

/**
 * Files `next build` reads, highest priority first.
 * An already-set process variable wins, matching Next and dotenv.
 * `.env.production` is included because the prebuild guard runs before Next
 * sets NODE_ENV and loads those files itself.
 */
const BUILD_ENV_FILES = ['.env.production.local', '.env.local', '.env.production', '.env']

export function loadNextBuildEnv(dir = process.cwd(), env: Record<string, string | undefined> = process.env): void {
  for (const file of BUILD_ENV_FILES) {
    const full = path.join(dir, file)
    if (!existsSync(full)) continue
    const parsed = parse(readFileSync(full))
    for (const [key, value] of Object.entries(parsed)) {
      if (env[key] === undefined) env[key] = value
    }
  }
}
