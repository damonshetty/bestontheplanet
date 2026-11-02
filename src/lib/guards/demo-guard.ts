export type GuardRecord = { collection: string; name: string; isDemo?: boolean | null }

const DEMO_NAME = /\bdemo\b|\bfictional\b|\bplaceholder\b|\btest data\b/i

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

export type RankFile = { path: string; json: unknown }

/** Any official-ranks file named test-data.json, or holding a rank set with isTest, blocks a public build. */
export function testRankProblems(env: Record<string, string | undefined>, files: RankFile[]): string[] {
  if (!isPublicBuild(env)) return []
  const problems: string[] = []
  for (const file of files) {
    if (/(^|\/)test-data\.json$/.test(file.path)) problems.push(`${file.path}: test data file present`)
    const json = file.json
    if (json && typeof json === 'object') {
      for (const [key, value] of Object.entries(json as Record<string, unknown>)) {
        if (value && typeof value === 'object' && (value as { isTest?: unknown }).isTest !== undefined && (value as { isTest?: unknown }).isTest !== false)
          problems.push(`${file.path}: ${key} is marked isTest`)
      }
    }
  }
  return problems
}
