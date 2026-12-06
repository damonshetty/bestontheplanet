export type OddsRow = {
  date: string
  /** Side named `home_team` in the file. The study uses this for the side the books list first, not the venue home side. */
  listedTeam: string
  otherTeam: string
  /** Margin-free closing probability of `listedTeam`, already scaled so the two sides add to 1. */
  listedProbability: number
  listedWon: boolean
  books: number
  formatLabel: string
  /** Null when the row is not a men's international ODI or T20 format label. */
  format: 'odi' | 't20' | null
  gender: string
}

export type ParseTallies = {
  dataRows: number
  rejected: Record<string, number>
}

const DATE = /^\d{4}-\d{2}-\d{2}$/

const FORMAT_LABELS: Record<string, 'odi' | 't20'> = {
  'One-day internationals (ODI)': 'odi',
  'T20 internationals': 't20',
}

/** Minimal CSV reader. Quotes may contain commas and doubled quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const pushRow = () => {
    row.push(field)
    field = ''
    if (!(row.length === 1 && row[0] === '')) rows.push(row)
    row = []
  }
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"'
          index += 1
        } else quoted = false
      } else field += char
      continue
    }
    if (char === '"') {
      quoted = true
      continue
    }
    if (char === ',') {
      row.push(field)
      field = ''
      continue
    }
    if (char === '\n') {
      pushRow()
      continue
    }
    if (char !== '\r') field += char
  }
  if (quoted) throw new Error('CSV ended inside a quoted field.')
  if (field.length > 0 || row.length > 0) pushRow()
  return rows
}

export function parseClosingCsv(text: string): { rows: OddsRow[]; tallies: ParseTallies } {
  const table = parseCsv(text.replace(/^\uFEFF/, ''))
  if (table.length === 0) throw new Error('Closing-price file is empty.')
  const header = table[0]
  const column = (name: string) => {
    const index = header.indexOf(name)
    if (index < 0) throw new Error(`Closing-price file is missing the ${name} column.`)
    return index
  }
  const date = column('date_utc')
  const listed = column('home_team')
  const other = column('away_team')
  const probability = column('home_no_vig_close_prob')
  const won = column('home_won')
  const books = column('n_books')
  const format = column('format')
  const gender = column('gender')
  const rows: OddsRow[] = []
  const rejected: Record<string, number> = {}
  const reject = (reason: string) => {
    rejected[reason] = (rejected[reason] ?? 0) + 1
  }
  for (const cells of table.slice(1)) {
    const value = (index: number) => (cells[index] ?? '').trim()
    const eventDate = value(date)
    const listedTeam = value(listed)
    const otherTeam = value(other)
    const formatLabel = value(format)
    const genderLabel = value(gender)
    const chance = Number(value(probability))
    const bookCount = Number(value(books))
    const wonFlag = value(won)
    if (!DATE.test(eventDate)) {
      reject('bad-date')
      continue
    }
    if (!listedTeam || !otherTeam || listedTeam === otherTeam) {
      reject('bad-teams')
      continue
    }
    if (!Number.isFinite(chance) || chance <= 0 || chance >= 1) {
      reject('bad-probability')
      continue
    }
    if (!Number.isInteger(bookCount) || bookCount < 3) {
      reject('books-below-3')
      continue
    }
    if (wonFlag !== '0' && wonFlag !== '1') {
      reject('bad-result')
      continue
    }
    rows.push({
      date: eventDate,
      listedTeam,
      otherTeam,
      listedProbability: chance,
      listedWon: wonFlag === '1',
      books: bookCount,
      formatLabel,
      format: FORMAT_LABELS[formatLabel] ?? null,
      gender: genderLabel,
    })
  }
  return { rows, tallies: { dataRows: table.length - 1, rejected } }
}
