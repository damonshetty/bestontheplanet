/**
 * A page that answers with a placeholder is a dead end even when it returns 200
 * and links home. The recruiter walk fails on these phrases.
 */
const DEAD_END = /\bcoming soon\b|\bTBC\b|\blorem ipsum\b|\bunder construction\b/i

export function comingSoonDeadEnd(text: string): string | null {
  const match = text.match(DEAD_END)
  return match ? match[0] : null
}
