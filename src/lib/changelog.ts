import entries from '../../data/changelog.json'

export type ChangelogEntry = {
  date: string
  title: string
  note: string
}

/** A short dated list is thin content. The public page stays noindex below this. */
export const CHANGELOG_MIN_INDEXABLE_ENTRIES = 20

function isEntry(value: unknown): value is ChangelogEntry {
  if (!value || typeof value !== 'object') return false
  const row = value as Partial<ChangelogEntry>
  return (
    typeof row.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
    typeof row.title === 'string' &&
    row.title.trim() !== '' &&
    typeof row.note === 'string' &&
    row.note.trim() !== ''
  )
}

export function loadChangelog(data: unknown = entries): ChangelogEntry[] {
  if (!Array.isArray(data)) return []
  return data.filter(isEntry).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
}

export function changelogIsThin(
  list: ChangelogEntry[] = loadChangelog(),
  minimum = CHANGELOG_MIN_INDEXABLE_ENTRIES,
): boolean {
  return list.length < minimum
}
