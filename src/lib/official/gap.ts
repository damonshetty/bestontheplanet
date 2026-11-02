export type OfficialList = {
  body: string
  sourceUrl: string
  asOf: string
  isTest: boolean
  ranks: Record<string, number>
}

export type GapRow = {
  personCode: string
  name: string
  slug: string
  formRank: number
  officialRank: number | null
  /** Positive: our form rank is better (higher) than the official one. */
  gap: number | null
}

/** Pairs our form rank with the official rank. Rows without a form rank are skipped. */
export function gapRows(
  rows: { personCode: string; name: string; slug: string; rank: number | null }[],
  official: OfficialList | null,
): GapRow[] {
  return rows
    .filter((row): row is typeof row & { rank: number } => row.rank != null)
    .map((row) => {
      const officialRank = official?.ranks[row.personCode] ?? null
      return {
        personCode: row.personCode,
        name: row.name,
        slug: row.slug,
        formRank: row.rank,
        officialRank,
        gap: officialRank == null ? null : officialRank - row.rank,
      }
    })
    .sort((a, b) => a.formRank - b.formRank)
}

/** The largest gap either way, or null when every rank agrees. */
export function biggestGap(rows: GapRow[]): GapRow | null {
  let best: GapRow | null = null
  for (const row of rows) {
    if (row.gap == null || row.gap === 0) continue
    if (!best || Math.abs(row.gap) > Math.abs(best.gap ?? 0)) best = row
  }
  return best
}

export function isValidOfficialList(value: unknown): value is OfficialList {
  if (!value || typeof value !== 'object') return false
  const list = value as Partial<OfficialList>
  return (
    typeof list.body === 'string' &&
    typeof list.sourceUrl === 'string' &&
    /^https:\/\//.test(list.sourceUrl) &&
    typeof list.asOf === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(list.asOf) &&
    typeof list.isTest === 'boolean' &&
    !!list.ranks &&
    typeof list.ranks === 'object'
  )
}

export type DateCheck = { ok: true; asOf: string } | { ok: false; reason: string; formAsOf: string | null; officialAsOf: string | null }

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** A gap is only fair when both lists are from the same day. Used by the weekly card and the form-vs-official pages. */
export function datesMatch(formAsOf: string | null | undefined, official: OfficialList | null): DateCheck {
  const form = formAsOf && DAY.test(formAsOf) ? formAsOf : null
  const off = official && DAY.test(official.asOf) ? official.asOf : null
  if (!official) return { ok: false, reason: 'No official list is on file.', formAsOf: form, officialAsOf: null }
  if (!form) return { ok: false, reason: 'The form ranking has no as-of date.', formAsOf: null, officialAsOf: off }
  if (!off) return { ok: false, reason: 'The official list has no as-of date.', formAsOf: form, officialAsOf: null }
  if (form !== off) return { ok: false, reason: `The dates do not match (form ${form}, official ${off}).`, formAsOf: form, officialAsOf: off }
  return { ok: true, asOf: form }
}
