export type ProvenanceSource = {
  name: string
  url: string
  licence: string
  role: string | null
}

export type ProvenanceMethod = {
  name: string
  slug: string
  versionLabel: string
}

export type ProvenanceSnapshot = {
  computedAt?: string | null
  asOf?: string | null
  versionLabel?: string | null
  methodName?: string | null
  methodSlug?: string | null
}

export type ProvenanceInput = {
  method?: ProvenanceMethod | null
  sources?: unknown
  snapshot?: ProvenanceSnapshot | null
}

export type RankingProvenance = {
  methodName: string | null
  methodSlug: string | null
  versionLabel: string | null
  methodologyHref: string | null
  sources: ProvenanceSource[]
  lastUpdated: string | null
  resultsThrough: string | null
}

function present(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

export function readSources(value: unknown): ProvenanceSource[] {
  if (!Array.isArray(value)) return []
  const sources: ProvenanceSource[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const record = item as { name?: unknown; url?: unknown; licence?: unknown; role?: unknown }
    const name = present(typeof record.name === 'string' ? record.name : null)
    const licence = present(typeof record.licence === 'string' ? record.licence : null)
    if (!name || !licence) continue
    sources.push({
      name,
      url: present(typeof record.url === 'string' ? record.url : null) ?? '',
      licence,
      role: present(typeof record.role === 'string' ? record.role : null),
    })
  }
  return sources
}

/**
 * Facts shown in the ranking provenance box. Last-updated comes only from a
 * stored snapshot (`computedAt` / `asOf`), never from the current time or the
 * build time. The method name and version prefer the snapshot that produced
 * the list on the page, and fall back to the category's linked method.
 */
export function rankingProvenance(input: ProvenanceInput): RankingProvenance {
  const snapshot = input.snapshot
  const methodName = present(snapshot?.methodName) ?? present(input.method?.name)
  const methodSlug = present(snapshot?.methodSlug) ?? present(input.method?.slug)
  const versionLabel = present(snapshot?.versionLabel) ?? present(input.method?.versionLabel)
  return {
    methodName,
    methodSlug,
    versionLabel,
    methodologyHref: methodSlug ? `/methodology/${methodSlug}` : null,
    sources: readSources(input.sources),
    lastUpdated: present(snapshot?.computedAt),
    resultsThrough: present(snapshot?.asOf),
  }
}
