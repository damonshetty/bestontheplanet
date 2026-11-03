import { execFile } from 'node:child_process'
import { readdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

import { assertCollectionAllowed, CRICSHEET_CREDIT } from '../importers/policy'
import { parseCricsheetBacktest } from '../lib/backtests/cricket'
import { writeBacktestDataset } from '../lib/backtests/dataset'
import type { BacktestDataset, BacktestRecord } from '../lib/backtests/types'
import type { CricketFormat } from '../lib/scoring/types'

import { flag } from './import-shared'

const execFileAsync = promisify(execFile)
const UA = 'bestontheplanet-backtest/0.2 (offline accuracy study; ODC-By Cricsheet)'
const CACHE = path.resolve('data/backtests/cache/cricsheet')
const OUT = path.resolve('data/backtests/cricket.json')

const PACKS: { format: CricketFormat; name: string; url: string }[] = [
  { format: 'test', name: 'tests_male_json.zip', url: 'https://cricsheet.org/downloads/tests_male_json.zip' },
  { format: 'odi', name: 'odis_male_json.zip', url: 'https://cricsheet.org/downloads/odis_male_json.zip' },
  { format: 't20', name: 't20s_male_json.zip', url: 'https://cricsheet.org/downloads/t20s_male_json.zip' },
]

/**
 * Builds the offline cricket backtest file from Cricsheet's men's international JSON.
 * Nothing is written to Payload. The public site does not read this file.
 */
async function main() {
  const from = flag('--from') ?? '2023-10-01'
  const to = flag('--to') ?? new Date().toISOString().slice(0, 10)
  const checkedOn = new Date().toISOString().slice(0, 10)
  const out = flag('--out') ?? OUT
  const records: BacktestRecord[] = []
  const reasons = new Map<string, number>()
  for (const pack of PACKS) {
    assertCollectionAllowed(pack.url)
    const zip = await download(pack.url, path.join(CACHE, pack.name), process.argv.includes('--refresh'))
    const dir = path.join(CACHE, pack.format)
    await rm(dir, { recursive: true, force: true })
    await execFileAsync('unzip', ['-q', '-o', zip, '-d', dir])
    const files = (await readdir(dir)).filter((file) => file.endsWith('.json'))
    console.error(`${pack.format}: ${files.length} files`)
    for (const file of files) {
      const matchId = file.replace(/\.json$/, '')
      const document = JSON.parse(await readFile(path.join(dir, file), 'utf8')) as unknown
      const parsed = parseCricsheetBacktest({
        document,
        matchId,
        format: pack.format,
        sourceUrl: pack.url,
        checkedOn,
        from,
        to,
      })
      if (!parsed.ok) {
        reasons.set(parsed.reason, (reasons.get(parsed.reason) ?? 0) + 1)
        continue
      }
      records.push(parsed.record)
    }
    await rm(dir, { recursive: true, force: true })
  }
  records.sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.matchId.localeCompare(b.matchId))
  const dataset: BacktestDataset = {
    schema: 'backtest-dataset/1',
    publication: 'backtest-only',
    publicSite: false,
    sport: 'cricket',
    checkedOn,
    licence: {
      name: 'Open Data Commons Attribution License (ODC-By) v1.0',
      uri: 'https://opendatacommons.org/licenses/by/1.0/',
      credit:
        'Contains information from Cricsheet (https://cricsheet.org/) which is made available under the ODC Attribution License (https://opendatacommons.org/licenses/by/1.0/).',
      sourceIndexUrl: 'https://cricsheet.org/downloads/',
    },
    window: { from, to },
    notes: [
      'Offline backtest only. This file is not loaded by the public site, which keeps the fictional demonstration and noindex.',
      CRICSHEET_CREDIT,
      'Men’s international Tests, ODIs and T20Is from the Cricsheet male JSON downloads. Leagues are not in these three files.',
      'Cricsheet withholds some Afghanistan matches. See https://cricsheet.org/article/explanation-for-withholding-of-afghanistani-matches.',
      'Each row is a single open-data source. secondSourceUrl is null. The study loader repeats the source URL only so the engine gate can run. That is not a second check.',
      'A super-over eliminator is treated as the match winner. Test draws, ties without a winner, and no-results are stored and marked not scoreable.',
      'Home is taken from “tour of X” when X is playing, otherwise from the city or venue. Other matches are neutral.',
      'The match date is the first day. A Test is forecast before it starts. The result then updates ratings from that start date.',
    ],
    records,
  }
  await writeBacktestDataset(out, dataset)
  const scoreable = records.filter((record) => record.scoreable).length
  const home = records.filter((record) => record.homeId).length
  console.log(
    JSON.stringify(
      {
        out,
        checkedOn,
        from,
        to,
        records: records.length,
        scoreable,
        home,
        neutral: records.length - home,
        skipped: Object.fromEntries(reasons),
      },
      null,
      2,
    ),
  )
}

async function download(url: string, file: string, refresh: boolean): Promise<string> {
  const { mkdir, stat } = await import('node:fs/promises')
  await mkdir(path.dirname(file), { recursive: true })
  if (!refresh) {
    try {
      const existing = await stat(file)
      if (existing.size > 0) {
        console.error(`cache ${file}`)
        return file
      }
    } catch {
      // Download below.
    }
  }
  console.error(`download ${url}`)
  const response = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/zip' } })
  if (!response.ok) throw new Error(`Cricsheet download failed (${response.status}) for ${url}`)
  await writeFile(file, Buffer.from(await response.arrayBuffer()))
  return file
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
