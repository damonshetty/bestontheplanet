export type SnapRow = { personCode: string; name: string; slug: string; rank: number | null; score: number | null; isDemo?: boolean }

export type Mover = {
  personCode: string
  name: string
  slug: string
  from: number | null
  to: number | null
  /** Places climbed. Positive is a rise. New entries count from one below the old list. */
  change: number
  scoreChange: number | null
  isNew: boolean
  isDemo: boolean
}

/** Diffs two ranked lists. Players who drop off entirely are reported as fallers to one below the new list. */
export function diffSnapshots(previous: SnapRow[], current: SnapRow[]): Mover[] {
  const before = new Map(previous.filter((row) => row.rank != null).map((row) => [row.personCode, row]))
  const after = new Map(current.filter((row) => row.rank != null).map((row) => [row.personCode, row]))
  const floorBefore = before.size + 1
  const floorAfter = after.size + 1
  const movers: Mover[] = []
  for (const [code, row] of after) {
    const old = before.get(code)
    const from = old?.rank ?? null
    const to = row.rank as number
    movers.push({
      personCode: code,
      name: row.name,
      slug: row.slug,
      from,
      to,
      change: (from ?? floorBefore) - to,
      scoreChange: old?.score != null && row.score != null ? Math.round((row.score - old.score) * 100) / 100 : null,
      isNew: from == null,
      isDemo: Boolean(row.isDemo),
    })
  }
  for (const [code, old] of before) {
    if (after.has(code)) continue
    movers.push({
      personCode: code,
      name: old.name,
      slug: old.slug,
      from: old.rank,
      to: null,
      change: (old.rank as number) - floorAfter,
      scoreChange: null,
      isNew: false,
      isDemo: Boolean(old.isDemo),
    })
  }
  return movers
}

export type MoverLists = { risers: Mover[]; fallers: Mover[]; entered: Mover[]; left: Mover[] }

/**
 * Risers and fallers only count players on both lists, so a short earlier list
 * cannot make a newcomer look like a faller. Newcomers and leavers are listed apart.
 */
export function risersAndFallers(movers: Mover[], limit = 5): MoverLists {
  const byName = (a: Mover, b: Mover) => a.name.localeCompare(b.name)
  const both = movers.filter((m) => m.from != null && m.to != null)
  return {
    risers: both.filter((m) => m.change > 0).sort((a, b) => b.change - a.change || byName(a, b)).slice(0, limit),
    fallers: both.filter((m) => m.change < 0).sort((a, b) => a.change - b.change || byName(a, b)).slice(0, limit),
    entered: movers.filter((m) => m.from == null).sort((a, b) => (a.to ?? 0) - (b.to ?? 0)),
    left: movers.filter((m) => m.to == null).sort((a, b) => (a.from ?? 0) - (b.from ?? 0)),
  }
}

/** Plain-text draft for a social post. It is only ever written to a file for Damon to read. */
export function draftPost(sport: string, asOf: string, lists: MoverLists, sourceUrl?: string): string {
  const line = (m: Mover) => `${m.name} ${m.change > 0 ? '▲' : '▼'}${Math.abs(m.change)} (now ${m.to})`
  const parts = [`${sport} form movers to ${asOf}`]
  if (lists.risers.length) parts.push(`Up: ${lists.risers.slice(0, 3).map(line).join(', ')}`)
  if (lists.fallers.length) parts.push(`Down: ${lists.fallers.slice(0, 3).map(line).join(', ')}`)
  if (lists.entered.length) parts.push(`New: ${lists.entered.slice(0, 3).map((m) => `${m.name} (${m.to})`).join(', ')}`)
  if (!lists.risers.length && !lists.fallers.length && !lists.entered.length) parts.push('No change in the top places.')
  parts.push(`As of ${asOf}.${sourceUrl ? ` Source: ${sourceUrl}` : ''}`)
  return parts.join('\n')
}
