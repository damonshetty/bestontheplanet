export type GuardRecord = { collection: string; name: string; isDemo?: boolean | null }

const DEMO_NAME = /\bdemo\b|\bfictional\b|\bplaceholder\b/i

/** Public means SITE_NOINDEX is exactly 'false'. Anything else keeps the site hidden. */
export function isPublicBuild(env: Record<string, string | undefined>): boolean {
  return env.SITE_NOINDEX === 'false'
}

/** Lists every demo record that would leak onto a public build. Empty means safe. */
export function demoGuardProblems(env: Record<string, string | undefined>, records: GuardRecord[]): string[] {
  if (!isPublicBuild(env)) return []
  return records
    .filter((record) => record.isDemo === true || DEMO_NAME.test(record.name))
    .map((record) => `${record.collection}: ${record.name}`)
}
