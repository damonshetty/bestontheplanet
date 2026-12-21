import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { datasetSummary, readBacktestDataset, studyPeople, toStudyResults } from '../lib/backtests/dataset'
import { MATCHING_RULES, joinMarkets, type MatchCandidate } from '../lib/market/match'
import { parseClosingCsv } from '../lib/market/parse'
import {
  MARKET_DISCLAIMER,
  MARKET_DISCLAIMER_URL,
  renderMarketReport,
  type MarketBenchmark,
} from '../lib/market/report'
import { alignToForecast, scoreOverlap, type OverlapRow } from '../lib/market/score'
import { CLOSING_FILE, assertPinnedFile } from '../lib/market/source'
import { backtestHistory } from '../lib/predictions/backtest'
import { methods } from '../seed/methods'

const CACHE = path.resolve('data/backtests/cache/market', CLOSING_FILE.name)
const JSON_OUT = path.resolve('data/backtests/market-benchmark.json')
const MARKDOWN_OUT = path.resolve('docs/backtests/market-benchmark.md')
const CRICKET = path.resolve('data/backtests/cricket.json')
const STORED = path.resolve('data/backtests/report.json')

/**
 * Offline market benchmark. Downloads the pinned CC BY file, checks the checksum,
 * and writes aggregate scores. It does not touch the public site, and it is not a CI job.
 */
async function main() {
  const downloadedOn = new Date().toISOString().slice(0, 10)
  console.error(`Downloading ${CLOSING_FILE.url}`)
  // Zenodo rejects Node's default user agent. The file is the public CC BY download.
  const response = await fetch(CLOSING_FILE.url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(120_000),
    headers: { 'user-agent': 'bestontheplanet-market-benchmark', accept: 'text/csv,*/*' },
  })
  if (!response.ok) throw new Error(`Download failed with HTTP ${response.status}.`)
  const bytes = Buffer.from(await response.arrayBuffer())
  const hashes = assertPinnedFile(bytes)
  await mkdir(path.dirname(CACHE), { recursive: true })
  await writeFile(CACHE, bytes)
  console.error(`Verified ${hashes.sha256} and wrote ${CACHE}`)

  const parsed = parseClosingCsv(bytes.toString('utf8'))
  const byFormatLabel: Record<string, number> = {}
  const byGender: Record<string, number> = {}
  for (const row of parsed.rows) {
    byFormatLabel[row.formatLabel] = (byFormatLabel[row.formatLabel] ?? 0) + 1
    byGender[row.gender || '(blank)'] = (byGender[row.gender || '(blank)'] ?? 0) + 1
  }

  const dataset = await readBacktestDataset(CRICKET)
  if (dataset.sport !== 'cricket') throw new Error('The market benchmark reads the cricket backtest file.')
  const config = methods.cricket
  if (config.version !== '0.2.0-draft') {
    throw new Error(`Expected methods.cricket to be 0.2.0-draft, found ${config.version}.`)
  }
  const records: MatchCandidate[] = dataset.records.map((record) => {
    if (record.cricketFormat !== 'test' && record.cricketFormat !== 'odi' && record.cricketFormat !== 't20') {
      throw new Error(`Match ${record.matchId} has no cricket format.`)
    }
    return {
      matchId: record.matchId,
      eventDate: record.eventDate,
      format: record.cricketFormat,
      personId: record.personId,
      opponentId: record.opponentId,
      outcome: record.outcome,
      scoreable: record.scoreable,
      homeId: record.homeId,
      resultLabel: record.resultLabel,
    }
  })
  const joined = joinMarkets({ rows: parsed.rows, records, window: dataset.window })
  console.error(`Matched ${joined.tallies.matched} of ${joined.tallies.internationalMen} men's international rows`)

  console.error('Walk-forward 0.2.0-draft on the matched matches')
  const history = backtestHistory({
    config,
    people: studyPeople(dataset.records),
    results: toStudyResults(dataset.records),
    eventIds: new Set(joined.matched.map((row) => row.matchId)),
  })
  const byMatch = new Map(history.events.map((event) => [event.sourceEventId, event]))
  const overlap: OverlapRow[] = []
  const skipped: Record<string, number> = {}
  for (const row of joined.matched) {
    const event = byMatch.get(row.matchId)
    if (!event) {
      skipped['missing-forecast'] = (skipped['missing-forecast'] ?? 0) + 1
      continue
    }
    const aligned = alignToForecast({
      outcomes: event.forecast.outcomes,
      ratings: event.forecast.ratings,
      listedTeam: row.listedTeam,
      otherTeam: row.otherTeam,
      listedProbability: row.listedProbability,
      winner: row.winner,
      homeId: row.homeId,
    })
    if ('error' in aligned) {
      skipped[aligned.error] = (skipped[aligned.error] ?? 0) + 1
      continue
    }
    overlap.push({ ...aligned, format: row.format })
  }
  if (overlap.length !== joined.matched.length) {
    throw new Error(`Refusing to score a partial join. Skipped ${JSON.stringify(skipped)}.`)
  }
  const scored = scoreOverlap(overlap)
  const bookCounts = joined.matched.map((row) => row.books)
  const summary = datasetSummary(dataset)
  const stored = storedCricket(JSON.parse(await readFile(STORED, 'utf8')))

  const benchmark: MarketBenchmark = {
    schema: 'market-benchmark/1',
    publication: 'backtest-only',
    publicSite: false,
    disclaimer: MARKET_DISCLAIMER,
    disclaimerUrl: MARKET_DISCLAIMER_URL,
    generatedOn: downloadedOn,
    command: 'npm run benchmark:market',
    model: {
      methodology: '0.2.0-draft',
      code: 'methods.cricket in src/seed/methods.ts, scored by backtestHistory',
      note: 'The model is the published 0.2.0-draft walk-forward. Each matched match is forecast from results on earlier dates only, inside the 12-month window, with the same code that produced data/backtests/report.json. Per-match probabilities are not stored in that report, so they are recomputed here from the current cricket.json. Ratings for a matched match still see every earlier scoreable match, including matches the odds file does not cover.',
    },
    cricsheet: {
      file: 'data/backtests/cricket.json',
      checkedOn: dataset.checkedOn,
      licence: dataset.licence.credit,
      records: summary.records,
      scoreable: summary.scoreable,
      window: dataset.window,
    },
    storedReport: stored,
    source: {
      name: CLOSING_FILE.name,
      url: CLOSING_FILE.url,
      recordUrl: CLOSING_FILE.recordUrl,
      doi: CLOSING_FILE.doi,
      studyUrl: CLOSING_FILE.studyUrl,
      licence: CLOSING_FILE.licence,
      licenceUrl: CLOSING_FILE.licenceUrl,
      credit: CLOSING_FILE.credit,
      publishedOn: CLOSING_FILE.publishedOn,
      downloadedOn,
      bytes: CLOSING_FILE.bytes,
      md5: hashes.md5,
      sha256: hashes.sha256,
    },
    fileCoverage: {
      dataRows: parsed.tallies.dataRows,
      rejected: parsed.tallies.rejected,
      byFormatLabel,
      byGender,
    },
    devig: {
      method:
        'Proportional normalisation divides each raw implied probability, 1 divided by the decimal price, by the sum of those raw values. The overround is that sum minus 1. A book whose raw values already add to 1 is unchanged. A Test draw is a third price in the same sum when the caller has one.',
      appliedToThisFile: false,
      reason:
        'The scored column is home_no_vig_close_prob. The study says each book’s two prices were turned into chances and scaled so the two teams add to 100%, then averaged across at least three books. That scaling is proportional normalisation. The CSV does not contain the decimal prices or a per-match overround, so this run cannot recompute the margin. The other side is 1 minus the published probability, and the pair already adds to 1. The study’s average cut across all 424 matches is 5.35%, which is not a per-match input here.',
      tests: 'src/lib/market/devig.test.ts checks the formula, including a three-outcome book whose middle price is the draw.',
    },
    draws:
      'The file has no Test label and no draw price. The study leaves out matches with no result, ties and super overs. The 0.2.0 forecast is two-way, and the stored winner sample already excludes Test draws. Three-way proportional normalisation is tested and is not applied to these rows. The column named home_team is the side the books list first. Venue home, used only by the home-team baseline, comes from cricket.json.',
    matching: {
      ...joined.tallies,
      matchedOnOrBeforeStoredTo: joined.matched.filter((row) => stored.to != null && row.date <= stored.to).length,
      rules: MATCHING_RULES,
    },
    booksOnMatched: {
      min: Math.min(...bookCounts),
      max: Math.max(...bookCounts),
      mean: bookCounts.reduce((total, count) => total + count, 0) / bookCounts.length,
    },
    overlap: scored,
  }

  await mkdir(path.dirname(JSON_OUT), { recursive: true })
  await mkdir(path.dirname(MARKDOWN_OUT), { recursive: true })
  await writeFile(JSON_OUT, `${JSON.stringify(benchmark, null, 2)}\n`)
  await writeFile(MARKDOWN_OUT, renderMarketReport(benchmark))
  console.log(
    [
      `n=${scored.counted}`,
      `modelLogLoss=${scored.model.logLoss?.toFixed(6)}`,
      `marketLogLoss=${scored.market.logLoss?.toFixed(6)}`,
      `difference=${scored.logLossDifference.point.toFixed(6)}`,
      `interval=${scored.logLossDifference.low.toFixed(6)}..${scored.logLossDifference.high.toFixed(6)}`,
    ].join(' '),
  )
  console.log(`Wrote ${JSON_OUT}`)
  console.log(`Wrote ${MARKDOWN_OUT}`)
}

function storedCricket(value: unknown): MarketBenchmark['storedReport'] {
  if (!Array.isArray(value)) throw new Error('data/backtests/report.json is not a list.')
  const cricket = value.find((entry) => isRecord(entry) && entry.sport === 'cricket')
  if (!isRecord(cricket) || !isRecord(cricket.sample) || !isRecord(cricket.engine)) {
    throw new Error('data/backtests/report.json has no cricket sample.')
  }
  const methodology = text(cricket.methodology)
  if (methodology !== '0.2.0-draft') {
    throw new Error(`Stored cricket report is ${methodology}, not 0.2.0-draft.`)
  }
  return {
    file: 'data/backtests/report.json',
    methodology,
    checkedOn: text(cricket.sample.checkedOn),
    records: numberValue(cricket.sample.records),
    scoreable: numberValue(cricket.sample.scoreable),
    from: textOrNull(cricket.sample.from),
    to: textOrNull(cricket.sample.to),
    accuracy: numberOrNull(cricket.engine.accuracy),
    brier: numberOrNull(cricket.engine.brier),
    logLoss: numberOrNull(cricket.engine.logLoss),
    note: 'Full-sample figures copied from the stored report. They are not the overlap, and this command does not rewrite that file.',
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error('Expected a string in the stored report.')
  return value
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function numberValue(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Expected a number in the stored report.')
  return value
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
