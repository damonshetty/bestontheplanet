const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export const COMPARE_LIMIT = 4

export type PlayerRef = {
  category: string
  person: string
  key: string
}

export type CompareSearchParams = {
  p?: string | string[]
  a?: string | string[]
  b?: string | string[]
  c?: string | string[]
  d?: string | string[]
}

export type CompareSelection = {
  refs: PlayerRef[]
  invalid: string[]
  overflow: boolean
  source: 'p' | 'legacy' | 'empty'
}

export function parsePlayerRef(value: string): PlayerRef | null {
  const trimmed = value.trim()
  const slash = trimmed.indexOf('/')
  if (slash <= 0 || slash !== trimmed.lastIndexOf('/')) return null
  const category = trimmed.slice(0, slash)
  const person = trimmed.slice(slash + 1)
  if (!SLUG.test(category) || !SLUG.test(person)) return null
  return { category, person, key: `${category}/${person}` }
}

function listed(value: string | string[] | undefined): string[] {
  if (!value) return []
  const values = Array.isArray(value) ? value : [value]
  return values.map((entry) => entry.trim()).filter((entry) => entry.length > 0)
}

/** Repeated `p` wins when any value is present. Otherwise `a`–`d` keep older two-player links working. */
export function parseCompareSearch(params: CompareSearchParams): CompareSelection {
  const fromP = listed(params.p)
  const legacy = [...listed(params.a), ...listed(params.b), ...listed(params.c), ...listed(params.d)]
  const raw = fromP.length > 0 ? fromP : legacy
  const source: CompareSelection['source'] = fromP.length > 0 ? 'p' : raw.length > 0 ? 'legacy' : 'empty'
  const refs: PlayerRef[] = []
  const invalid: string[] = []
  const seen = new Set<string>()
  let overflow = false
  for (const value of raw) {
    const parsed = parsePlayerRef(value)
    if (!parsed) {
      invalid.push(value)
      continue
    }
    if (seen.has(parsed.key)) continue
    seen.add(parsed.key)
    if (refs.length >= COMPARE_LIMIT) {
      overflow = true
      continue
    }
    refs.push(parsed)
  }
  return { refs, invalid, overflow, source }
}

export function compareHref(refs: Pick<PlayerRef, 'category' | 'person'>[]): string {
  if (refs.length === 0) return '/compare'
  const query = refs.map((ref) => `p=${encodeURIComponent(`${ref.category}/${ref.person}`)}`).join('&')
  return `/compare?${query}`
}

export function compareOgPath(refs: Pick<PlayerRef, 'category' | 'person'>[]): string {
  return compareHref(refs).replace('/compare', '/compare/og')
}
