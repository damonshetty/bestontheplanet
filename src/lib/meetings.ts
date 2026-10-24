export type MeetingSide = {
  eventName: string
  eventDate: string
  outcome: string | null
  position: number | null
  score: number | null
  opponent: string | null
  sourceUrl: string
}

export type Meeting = {
  key: string
  eventName: string
  eventDate: string
  left: string
  right: string
  sourceUrl: string
  secondNote: string
}

function sideText(name: string, side: MeetingSide | null): string {
  if (!side) return `${name} is not on this card`
  if (side.outcome === 'win') return `${name} won`
  if (side.outcome === 'loss') return `${name} lost`
  if (side.outcome === 'draw') return `${name} drew`
  if (side.position != null) return `${name} P${side.position}`
  if (side.score != null) return `${name} scored ${side.score}`
  return name
}

export function findMeetings(leftName: string, rightName: string, left: MeetingSide[], right: MeetingSide[]): Meeting[] {
  const keyOf = (row: MeetingSide) => `${row.eventDate}|${row.eventName}`
  const rightByEvent = new Map(right.map((row) => [keyOf(row), row]))
  const seen = new Set<string>()
  const meetings: Meeting[] = []
  for (const row of left) {
    const key = keyOf(row)
    if (seen.has(key)) continue
    const other = rightByEvent.get(key) ?? null
    const direct = row.opponent === rightName || other?.opponent === leftName
    if (!other && !direct) continue
    seen.add(key)
    meetings.push({
      key,
      eventName: row.eventName,
      eventDate: row.eventDate,
      left: sideText(leftName, row),
      right: sideText(rightName, other),
      sourceUrl: row.sourceUrl,
      secondNote: other ? 'Both cards are stored.' : 'Only one card names the other player.',
    })
  }
  return meetings.sort((a, b) => b.eventDate.localeCompare(a.eventDate) || a.eventName.localeCompare(b.eventName))
}
