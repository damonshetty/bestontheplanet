import testData from '../../../data/official-ranks/test-data.json'

import { fideListLabel, fidePlayer, fideStandardList } from './fide'
import { isValidOfficialList, type OfficialList } from './gap'

export const OFFICIAL_SPORTS = ['snooker', 'darts', 'cricket', 'formula-1', 'chess'] as const

export function officialList(slug: string): OfficialList | null {
  const value = (testData as Record<string, unknown>)[slug]
  return isValidOfficialList(value) ? value : null
}

export type PublicOfficialList = OfficialList & {
  /** Short label for the list, such as "November 2026 standard list". */
  label: string | null
  /** Where official ranks came from, for the source line. */
  kind: 'fide-standard' | 'test'
}

type BoardRowLike = { personCode: string; name: string; rank: number | null; isDemo?: boolean }

/**
 * The official list a public page may show next to a board.
 *
 * Chess: the stored FIDE standard list, matched by FIDE ID from the broadcast
 * PGN (never a free name search). Ranks are FIDE world ranks.
 *
 * Other sports: the invented test list is used only on a fictional demo
 * board. A real board never gets invented official ranks, so cricket returns
 * null until a checked official list is stored.
 */
export function publicOfficialList(slug: string, rows: readonly BoardRowLike[]): PublicOfficialList | null {
  const demo = rows.length > 0 && rows.every((row) => row.isDemo)
  if (slug === 'chess' && !demo) {
    const list = fideStandardList()
    const ranks: Record<string, number> = {}
    for (const row of rows) {
      const player = fidePlayer(row.name)
      if (player && player.rank != null && !player.inactive) ranks[row.personCode] = player.rank
    }
    if (Object.keys(ranks).length === 0) return null
    return {
      body: list.body,
      sourceUrl: list.sourcePage,
      asOf: list.publishedOn,
      isTest: false,
      ranks,
      label: `${fideListLabel(list.listMonth)} standard list`,
      kind: 'fide-standard',
    }
  }
  if (!demo) return null
  const test = officialList(slug)
  return test ? { ...test, label: null, kind: 'test' } : null
}
