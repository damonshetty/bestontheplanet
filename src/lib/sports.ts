export type SportTheme = {
  texture: string
  epithet: string
  surface: string
}

const THEMES: Record<string, SportTheme> = {
  snooker: { texture: 'texture-snooker', epithet: 'On the baize', surface: 'Baize' },
  darts: { texture: 'texture-darts', epithet: 'On the oche', surface: 'Oche' },
  cricket: { texture: 'texture-cricket', epithet: 'At the crease', surface: 'Crease' },
  'formula-1': { texture: 'texture-formula-1', epithet: 'On the grid', surface: 'Grid' },
  chess: { texture: 'texture-chess', epithet: 'At the board', surface: 'Board' },
}

export function sportTheme(slug: string): SportTheme {
  return THEMES[slug] ?? { texture: 'texture-default', epithet: 'Current form', surface: 'Form' }
}

export const LAUNCH_ORDER = ['snooker', 'darts', 'cricket', 'formula-1', 'chess']

/** Sports shown on the public site at launch. Other category code is kept, but hidden. */
export const LAUNCH_SPORTS = ['chess', 'cricket'] as const

export function launchOrder(slug: string): number {
  const index = LAUNCH_ORDER.indexOf(slug)
  return index === -1 ? 99 : index
}

type Env = Record<string, string | undefined>

/**
 * Public sports list.
 * Unset defaults to chess and cricket (the agreed launch scope).
 * Set BOTP_ENABLED_SPORTS=all to show every category (local demonstration).
 * Otherwise a comma-separated list of category slugs.
 */
export function enabledSportSlugs(env: Env = process.env): 'all' | string[] {
  const raw = env.BOTP_ENABLED_SPORTS?.trim()
  if (!raw) return [...LAUNCH_SPORTS]
  if (raw.toLowerCase() === 'all') return 'all'
  const slugs = raw
    .split(',')
    .map((slug) => slug.trim().toLowerCase())
    .filter(Boolean)
  return slugs.length > 0 ? slugs : [...LAUNCH_SPORTS]
}

/** Whether a ranking category slug may appear in navigation, sitemap, search or public pages. */
export function isSportEnabled(slug: string, env: Env = process.env): boolean {
  const enabled = enabledSportSlugs(env)
  if (enabled === 'all') return true
  return enabled.includes(slug.toLowerCase())
}

/** Hub slugs that still have at least one enabled ranking child. */
export function visibleHubSlugs(
  enabledRankings: Array<{ parent?: { slug: string } | null }>,
): Set<string> {
  const slugs = new Set<string>()
  for (const ranking of enabledRankings) {
    if (ranking.parent?.slug) slugs.add(ranking.parent.slug)
  }
  return slugs
}
