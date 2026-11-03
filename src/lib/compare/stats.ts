export type StatDirection = 'higher' | 'lower'

export type CompareStatInput = {
  key: string
  rank: number | null
  score: number | null
  elo: number | null
  deviation: number | null
  movement: number | null
  results: number | null
}

export type StatCell = {
  key: string
  value: number | null
  text: string
}

export type StatRow = {
  id: string
  label: string
  note: string
  direction: StatDirection
  cells: StatCell[]
  best: string[]
}

export function bestKeys(cells: { key: string; value: number | null }[], direction: StatDirection): string[] {
  const present = cells.filter((cell) => cell.value != null && Number.isFinite(cell.value))
  if (present.length === 0) return []
  const target =
    direction === 'higher'
      ? Math.max(...present.map((cell) => cell.value as number))
      : Math.min(...present.map((cell) => cell.value as number))
  const winners = present.filter((cell) => cell.value === target)
  // When everyone ties there is no leader, so mark nothing rather than every cell.
  if (present.length > 1 && winners.length === present.length) return []
  return winners.map((cell) => cell.key)
}

function cell(key: string, value: number | null, text: string): StatCell {
  return { key, value, text }
}

function decimal(value: number | null, digits: number): string {
  if (value == null || !Number.isFinite(value)) return '–'
  return value.toFixed(digits)
}

function integer(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '–'
  return String(Math.round(value))
}

function movementText(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '–'
  if (value > 0) return `+${value}`
  if (value < 0) return `−${Math.abs(value)}`
  return '0'
}

export function compareStatRows(players: CompareStatInput[]): StatRow[] {
  const specs: {
    id: string
    label: string
    note: string
    direction: StatDirection
    value: (player: CompareStatInput) => number | null
    text: (value: number | null) => string
  }[] = [
    { id: 'rank', label: 'Rank', note: 'Lower is better', direction: 'lower', value: (player) => player.rank, text: integer },
    { id: 'score', label: 'Form score', note: 'Higher is better', direction: 'higher', value: (player) => player.score, text: (value) => decimal(value, 2) },
    { id: 'elo', label: 'Rating', note: 'Higher is better', direction: 'higher', value: (player) => player.elo, text: integer },
    {
      id: 'deviation',
      label: 'Rating deviation',
      note: 'Lower means a tighter band',
      direction: 'lower',
      value: (player) => player.deviation,
      text: (value) => decimal(value, 1),
    },
    {
      id: 'movement',
      label: 'Movement',
      note: 'Places climbed since the previous snapshot',
      direction: 'higher',
      value: (player) => player.movement,
      text: movementText,
    },
    {
      id: 'results',
      label: 'Results counted',
      note: 'Verified results inside the window',
      direction: 'higher',
      value: (player) => player.results,
      text: integer,
    },
  ]
  return specs.map((spec) => {
    const cells = players.map((player) => cell(player.key, spec.value(player), spec.text(spec.value(player))))
    return {
      id: spec.id,
      label: spec.label,
      note: spec.note,
      direction: spec.direction,
      cells,
      best: bestKeys(cells, spec.direction),
    }
  })
}
