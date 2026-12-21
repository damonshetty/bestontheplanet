import { readRepoJson } from './repo'

type Dataset = {
  checkedOn: string
  window: { from: string; to: string }
  notes: string[]
  licence?: { name?: string; uri?: string; credit?: string; sourceIndexUrl?: string }
  records: Array<Record<string, unknown>>
}

export type DatasetLicence = { name: string; uri: string; credit: string; sourceIndexUrl: string }

export type CricketCoverage = {
  file: string
  checkedOn: string
  from: string
  to: string
  records: number
  scoreable: number
  byFormat: { test: number; odi: number; t20: number; other: number }
  notes: string[]
  licence: DatasetLicence
}

export type ChessCoverage = {
  file: string
  checkedOn: string
  from: string
  to: string
  records: number
  events: number
  classical: number
  womensGames: number
  womensEvents: number
  byOutcome: Record<string, number>
  notes: string[]
  licence: DatasetLicence
}

function licenceOf(data: Dataset, file: string): DatasetLicence {
  const licence = data.licence
  if (!licence?.name || !licence.uri || !licence.credit || !licence.sourceIndexUrl) {
    throw new Error(`${file} is missing a licence name, uri, credit or source`)
  }
  return {
    name: licence.name,
    uri: licence.uri,
    credit: licence.credit,
    sourceIndexUrl: licence.sourceIndexUrl,
  }
}

/** A women's event is one whose name or source URL contains "women". */
export function isWomensChessRow(row: { eventName?: unknown; sourceUrl?: unknown }): boolean {
  const blob = `${typeof row.eventName === 'string' ? row.eventName : ''} ${typeof row.sourceUrl === 'string' ? row.sourceUrl : ''}`
  return blob.toLowerCase().includes('women')
}

export function cricketCoverage(): CricketCoverage {
  const file = 'data/backtests/cricket.json'
  const data = readRepoJson<Dataset>(file)
  const byFormat = { test: 0, odi: 0, t20: 0, other: 0 }
  let scoreable = 0
  for (const row of data.records) {
    if (row.scoreable === true) scoreable += 1
    const format = row.cricketFormat
    if (format === 'test' || format === 'odi' || format === 't20') byFormat[format] += 1
    else byFormat.other += 1
  }
  return {
    file,
    checkedOn: data.checkedOn,
    from: data.window.from,
    to: data.window.to,
    records: data.records.length,
    scoreable,
    byFormat,
    notes: data.notes,
    licence: licenceOf(data, file),
  }
}

export function chessCoverage(): ChessCoverage {
  const file = 'data/backtests/chess.json'
  const data = readRepoJson<Dataset>(file)
  const events = new Set<string>()
  const womensEvents = new Set<string>()
  const byOutcome: Record<string, number> = {}
  let classical = 0
  let womensGames = 0
  for (const row of data.records) {
    const name = typeof row.eventName === 'string' ? row.eventName : ''
    if (name) events.add(name)
    if (row.timeControl === 'classical') classical += 1
    const outcome = typeof row.outcome === 'string' ? row.outcome : 'missing'
    byOutcome[outcome] = (byOutcome[outcome] ?? 0) + 1
    if (isWomensChessRow(row)) {
      womensGames += 1
      if (name) womensEvents.add(name)
    }
  }
  return {
    file,
    checkedOn: data.checkedOn,
    from: data.window.from,
    to: data.window.to,
    records: data.records.length,
    events: events.size,
    classical,
    womensGames,
    womensEvents: womensEvents.size,
    byOutcome,
    notes: data.notes,
    licence: licenceOf(data, file),
  }
}
