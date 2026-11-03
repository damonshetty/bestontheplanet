export type ResultCard = {
  eventName: string
  eventDate: string
  outcome: string | null
  position: number | null
  opponent: string | null
}

export type PairRecord = {
  leftWins: number
  rightWins: number
  draws: number
}

export type RecordPlayer = {
  key: string
  name: string
  results: ResultCard[]
}

export type RecordCell = PairRecord & {
  row: string
  column: string
}

function eventKey(card: ResultCard): string {
  return `${card.eventDate}|${card.eventName}`
}

function group(cards: ResultCard[]): Map<string, ResultCard[]> {
  const grouped = new Map<string, ResultCard[]>()
  for (const card of cards) {
    const rows = grouped.get(eventKey(card)) ?? []
    rows.push(card)
    grouped.set(eventKey(card), rows)
  }
  return grouped
}

function isOutcome(value: string | null): value is 'win' | 'loss' | 'draw' {
  return value === 'win' || value === 'loss' || value === 'draw'
}

/** Prefer a stated result. A position is only a fallback for field events. */
function pick(cards: ResultCard[]): ResultCard | null {
  return cards.find((card) => isOutcome(card.outcome)) ?? cards.find((card) => card.position != null) ?? null
}

function fromOutcome(outcome: 'win' | 'loss' | 'draw'): 'left' | 'right' | 'draw' {
  if (outcome === 'win') return 'left'
  if (outcome === 'loss') return 'right'
  return 'draw'
}

function flip(verdict: 'left' | 'right' | 'draw'): 'left' | 'right' | 'draw' {
  if (verdict === 'left') return 'right'
  if (verdict === 'right') return 'left'
  return 'draw'
}

/**
 * One meeting per event. A named opponent result beats positions.
 * A shared event with no outcome and no comparable positions is not a win.
 */
export function pairRecord(leftName: string, rightName: string, leftCards: ResultCard[], rightCards: ResultCard[]): PairRecord {
  const leftBy = group(leftCards)
  const rightBy = group(rightCards)
  const keys = new Set([...leftBy.keys(), ...rightBy.keys()])
  let leftWins = 0
  let rightWins = 0
  let draws = 0
  for (const key of keys) {
    const left = pick(leftBy.get(key) ?? [])
    const right = pick(rightBy.get(key) ?? [])
    let verdict: 'left' | 'right' | 'draw' | null = null
    if (left && left.opponent === rightName && isOutcome(left.outcome)) verdict = fromOutcome(left.outcome)
    else if (right && right.opponent === leftName && isOutcome(right.outcome)) verdict = flip(fromOutcome(right.outcome))
    else if (left?.position != null && right?.position != null) {
      if (left.position < right.position) verdict = 'left'
      else if (right.position < left.position) verdict = 'right'
      else verdict = 'draw'
    }
    if (verdict === 'left') leftWins += 1
    else if (verdict === 'right') rightWins += 1
    else if (verdict === 'draw') draws += 1
  }
  return { leftWins, rightWins, draws }
}

export function recordsGrid(players: RecordPlayer[]): RecordCell[] {
  const cells: RecordCell[] = []
  for (const row of players) {
    for (const column of players) {
      if (row.key === column.key) continue
      cells.push({
        row: row.key,
        column: column.key,
        ...pairRecord(row.name, column.name, row.results, column.results),
      })
    }
  }
  return cells
}
