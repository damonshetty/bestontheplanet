export type HistoryPoint = {
  asOf: string
  rank: number | null
  score: number | null
  elo: number | null
  ratingLow: number | null
  ratingHigh: number | null
  ratingDeviation: number | null
}

export type HistoryRow = {
  rank: number | null
  score: number | null
  elo: number | null
  ratingLow: number | null
  ratingHigh: number | null
  ratingDeviation: number | null
}

export type HistoryDoc = {
  id: number
  asOf: string
  computedAt: string
  row: HistoryRow | null
}

/** Keep the newest snapshot for each date so a recompute does not draw the line twice. */
export function collapseHistory(docs: HistoryDoc[]): HistoryPoint[] {
  const byDate = new Map<string, HistoryDoc>()
  for (const doc of docs) {
    if (!doc.asOf || !doc.row) continue
    const existing = byDate.get(doc.asOf)
    const newer =
      !existing ||
      doc.computedAt > existing.computedAt ||
      (doc.computedAt === existing.computedAt && doc.id > existing.id)
    if (newer) byDate.set(doc.asOf, doc)
  }
  return [...byDate.values()]
    .sort((a, b) => a.asOf.localeCompare(b.asOf) || a.id - b.id)
    .map((doc) => ({
      asOf: doc.asOf,
      rank: doc.row?.rank ?? null,
      score: doc.row?.score ?? null,
      elo: doc.row?.elo ?? null,
      ratingLow: doc.row?.ratingLow ?? null,
      ratingHigh: doc.row?.ratingHigh ?? null,
      ratingDeviation: doc.row?.ratingDeviation ?? null,
    }))
}

export function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
