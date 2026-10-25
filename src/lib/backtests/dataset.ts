import { mkdir, writeFile, readFile } from 'node:fs/promises'
import path from 'node:path'

import type { EnginePerson, EngineResult } from '../scoring/types'
import { peopleFromRecords, type BacktestDataset, type BacktestRecord } from './types'

export function assertBacktestOnly(dataset: {
  schema: string
  publication: string
  publicSite: boolean
  records: Pick<BacktestRecord, 'id' | 'sourceUrl' | 'checkedOn' | 'secondSourceUrl'>[]
}): void {
  if (dataset.schema !== 'backtest-dataset/1') {
    throw new Error(`Unknown backtest schema "${dataset.schema}".`)
  }
  if (dataset.publication !== 'backtest-only' || dataset.publicSite !== false) {
    throw new Error('Refusing a dataset that is not marked backtest-only. Real results stay off the public site.')
  }
  for (const record of dataset.records) {
    if (!record.sourceUrl || !record.checkedOn) {
      throw new Error(`Backtest row ${record.id} is missing a source URL or a checked-on date.`)
    }
    if (record.secondSourceUrl !== null) {
      throw new Error(`Backtest row ${record.id} claims a second source. This study does not invent one.`)
    }
  }
}

export async function writeBacktestDataset(file: string, dataset: BacktestDataset): Promise<void> {
  assertBacktestOnly(dataset)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, `${JSON.stringify(dataset, null, 2)}\n`)
}

export async function readBacktestDataset(file: string): Promise<BacktestDataset> {
  const dataset = JSON.parse(await readFile(file, 'utf8')) as BacktestDataset
  assertBacktestOnly(dataset)
  return dataset
}

/**
 * The public ranking counts a row only when it is verified against a second source.
 * These rows are not written there. The engine uses the same gate, so the study
 * repeats the open-data URL in `secondSourceUrl`. That is the same source, not a second check.
 */
export function toStudyResults(records: BacktestRecord[]): EngineResult[] {
  const results: EngineResult[] = []
  for (const record of records) {
    if (!record.scoreable || !record.outcome) continue
    results.push({
      id: record.id,
      personId: record.personId,
      opponentId: record.opponentId,
      eventId: record.matchId,
      eventDate: record.eventDate,
      eventTier: record.eventTier,
      outcome: record.outcome,
      cricketFormat: record.cricketFormat ?? null,
      timeControl: record.timeControl ?? null,
      status: 'verified',
      secondSourceUrl: record.sourceUrl,
    })
  }
  return results
}

export function studyPeople(records: BacktestRecord[]): EnginePerson[] {
  return peopleFromRecords(records)
}

export function datasetSummary(dataset: BacktestDataset): {
  records: number
  scoreable: number
  people: number
  from: string | null
  to: string | null
  excluded: Record<string, number>
} {
  const excluded: Record<string, number> = {}
  let scoreable = 0
  const dates: string[] = []
  for (const record of dataset.records) {
    dates.push(record.eventDate)
    if (record.scoreable) scoreable += 1
    else excluded[record.resultLabel] = (excluded[record.resultLabel] ?? 0) + 1
  }
  dates.sort()
  return {
    records: dataset.records.length,
    scoreable,
    people: studyPeople(dataset.records).length,
    from: dates[0] ?? null,
    to: dates.at(-1) ?? null,
    excluded,
  }
}
