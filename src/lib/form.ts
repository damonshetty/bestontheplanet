export function formValue(input: { outcome?: string | null; position?: number | null }): number | null {
  if (input.outcome === 'win') return 1
  if (input.outcome === 'draw') return 0.5
  if (input.outcome === 'loss') return 0
  if (input.position != null && input.position > 0) return Math.max(0.08, 1 - (input.position - 1) * 0.3)
  return null
}

export function formSeries<T extends { eventDate: string; outcome?: string | null; position?: number | null }>(
  results: T[],
  limit = 8,
): number[] {
  const points = results
    .map((result) => ({ date: result.eventDate, value: formValue(result) }))
    .filter((point): point is { date: string; value: number } => point.value != null && point.date !== '')
    .sort((a, b) => a.date.localeCompare(b.date))
  return points.slice(-limit).map((point) => point.value)
}
