export function pickFreshest<T extends { asOf: string; computedAt: string }>(docs: T[]): T | undefined {
  if (docs.length === 0) return undefined
  return [...docs].sort((a, b) => b.asOf.localeCompare(a.asOf) || b.computedAt.localeCompare(a.computedAt))[0]
}
