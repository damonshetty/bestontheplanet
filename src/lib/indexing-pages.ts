import { db, type CategoryCard, type SnapshotView } from '@/lib/data'
import { countVerifiedNonDemoResults, hubMeetsIndexGate, rankingMeetsIndexGate, rankedNonDemoCount, personMeetsIndexGate } from '@/lib/indexing'

export async function categoryPageIsIndexable(input: {
  kind: 'hub' | 'ranking'
  id: number
  snapshot: SnapshotView | null
  children?: Pick<CategoryCard, 'id' | 'kind'>[]
}): Promise<boolean> {
  const payload = await db()
  if (input.kind === 'ranking') {
    const ranked = (input.snapshot?.ranked ?? []).filter((row) => !row.isDemo).length
    const results = await countVerifiedNonDemoResults(payload, { category: { equals: input.id } })
    return rankingMeetsIndexGate({ rankedNonDemoCount: ranked, verifiedNonDemoResultCount: results })
  }
  const flags: boolean[] = []
  for (const child of (input.children ?? []).filter((entry) => entry.kind === 'ranking')) {
    const ranked = await rankedNonDemoCount(payload, child.id)
    const results = await countVerifiedNonDemoResults(payload, { category: { equals: child.id } })
    flags.push(rankingMeetsIndexGate({ rankedNonDemoCount: ranked, verifiedNonDemoResultCount: results }))
  }
  return hubMeetsIndexGate(flags)
}

export async function personPageIsIndexable(person: { id: number; isDemo: boolean }): Promise<boolean> {
  if (person.isDemo) return false
  const payload = await db()
  const count = await countVerifiedNonDemoResults(payload, { person: { equals: person.id } })
  return personMeetsIndexGate({ isDemo: false, verifiedNonDemoResultCount: count })
}
