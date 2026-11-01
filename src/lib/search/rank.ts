import { fold } from '../text'

export type CatalogueKind = 'player' | 'sport' | 'event' | 'page'

export type CatalogueEntry = {
  id: string
  kind: CatalogueKind
  title: string
  href: string
  aliases: string[]
  nationality: string | null
  sport: string | null
  isDemo: boolean
  detail: string
}

export type MatchField = 'name' | 'nickname' | 'country' | 'sport'

export type RankedMatch = {
  entry: CatalogueEntry
  score: number
  matchedOn: MatchField
}

const MIN_SCORE = 520
const KIND_ORDER: Record<CatalogueKind, number> = { sport: 0, page: 1, player: 2, event: 3 }

/** Accent-folded, punctuation-stripped search key. Apostrophes are removed so O'Sullivan matches Osullivan. */
export function normaliseSearch(value: string): string {
  return fold(value)
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Optimal string alignment (adjacent transpositions count as one edit). */
export function damerauLevenshtein(a: string, b: string, max = 4): number {
  if (a === b) return 0
  const al = a.length
  const bl = b.length
  if (al === 0) return bl
  if (bl === 0) return al
  if (Math.abs(al - bl) > max) return max + 1
  const row = Array.from({ length: al + 1 }, () => new Array<number>(bl + 1).fill(0))
  for (let i = 0; i <= al; i += 1) row[i][0] = i
  for (let j = 0; j <= bl; j += 1) row[0][j] = j
  for (let i = 1; i <= al; i += 1) {
    let rowMin = max + 1
    for (let j = 1; j <= bl; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let value = Math.min(row[i - 1][j] + 1, row[i][j - 1] + 1, row[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, row[i - 2][j - 2] + 1)
      }
      row[i][j] = value
      if (value < rowMin) rowMin = value
    }
    if (rowMin > max) return max + 1
  }
  return row[al][bl]
}

function tokenSimilarity(queryToken: string, fieldToken: string): number {
  if (queryToken === fieldToken) return 1
  const shorter = queryToken.length <= fieldToken.length ? queryToken : fieldToken
  const longer = shorter === queryToken ? fieldToken : queryToken
  if (shorter.length >= 3 && longer.startsWith(shorter)) return 0.92
  if (queryToken.length >= 4 && fieldToken.includes(queryToken)) return 0.86
  const allowance = queryToken.length <= 4 ? 1 : queryToken.length <= 8 ? 2 : 3
  const distance = damerauLevenshtein(queryToken, fieldToken, allowance)
  if (distance > allowance) return 0
  const similarity = 1 - distance / Math.max(queryToken.length, fieldToken.length)
  return similarity >= 0.74 ? similarity : 0
}

function fieldScore(query: string, field: string): number {
  const q = normaliseSearch(query)
  const f = normaliseSearch(field)
  if (q.length < 2 || !f) return 0
  if (f === q) return 1000
  if (f.startsWith(q)) return 880
  if (q.length >= 3 && f.includes(q)) return 760
  const qTokens = q.split(' ')
  const fTokens = f.split(' ')
  let total = 0
  let matched = 0
  for (const token of qTokens) {
    let best = 0
    for (const fieldToken of fTokens) best = Math.max(best, tokenSimilarity(token, fieldToken))
    if (best >= 0.74) matched += 1
    total += best
  }
  if (matched !== qTokens.length) return 0
  const closeness = total / qTokens.length
  const fieldCoverage = matched / fTokens.length
  return Math.round(closeness * (760 + 80 * fieldCoverage))
}

function bestScore(query: string, entry: CatalogueEntry): { score: number; matchedOn: MatchField } {
  const fields: { value: string; weight: number; matchedOn: MatchField }[] = [
    { value: entry.title, weight: 1, matchedOn: 'name' },
  ]
  for (const alias of entry.aliases) fields.push({ value: alias, weight: 0.97, matchedOn: 'nickname' })
  if (entry.sport) fields.push({ value: entry.sport, weight: 0.78, matchedOn: 'sport' })
  if (entry.nationality) fields.push({ value: entry.nationality, weight: 0.9, matchedOn: 'country' })
  let best = 0
  let matchedOn: MatchField = 'name'
  for (const field of fields) {
    const score = Math.round(fieldScore(query, field.value) * field.weight)
    if (score > best) {
      best = score
      matchedOn = field.matchedOn
    }
  }
  return { score: best, matchedOn }
}

export function rankSearch(query: string, entries: CatalogueEntry[], limit = 8): RankedMatch[] {
  if (normaliseSearch(query).length < 2) return []
  const scored: RankedMatch[] = []
  for (const entry of entries) {
    const scoredField = bestScore(query, entry)
    if (scoredField.score >= MIN_SCORE) scored.push({ entry, score: scoredField.score, matchedOn: scoredField.matchedOn })
  }
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      KIND_ORDER[a.entry.kind] - KIND_ORDER[b.entry.kind] ||
      a.entry.title.localeCompare(b.entry.title),
  )
  return scored.slice(0, limit)
}

const LAUNCH_ORDER = ['snooker', 'darts', 'cricket', 'formula-1', 'chess']

export function suggestRankings(entries: CatalogueEntry[]): CatalogueEntry[] {
  return entries
    .filter((entry) => entry.kind === 'sport' && entry.detail === 'Ranking')
    .sort((a, b) => {
      const ai = LAUNCH_ORDER.indexOf(a.href.replace(/^\//, ''))
      const bi = LAUNCH_ORDER.indexOf(b.href.replace(/^\//, ''))
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi) || a.title.localeCompare(b.title)
    })
}
