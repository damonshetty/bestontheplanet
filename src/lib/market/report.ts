import type { MatchTallies } from './match'
import type { OverlapScore, SeriesMetrics } from './score'

export const MARKET_DISCLAIMER = 'For demonstration only, not betting advice. 18+ if you gamble'
export const MARKET_DISCLAIMER_URL = 'https://www.begambleaware.org/'

export type MarketBenchmark = {
  schema: 'market-benchmark/1'
  publication: 'backtest-only'
  publicSite: false
  disclaimer: typeof MARKET_DISCLAIMER
  disclaimerUrl: typeof MARKET_DISCLAIMER_URL
  generatedOn: string
  command: 'npm run benchmark:market'
  model: {
    methodology: '0.2.0-draft'
    code: string
    note: string
  }
  cricsheet: {
    file: string
    checkedOn: string
    licence: string
    records: number
    scoreable: number
    window: { from: string; to: string }
  }
  storedReport: {
    file: string
    methodology: string
    checkedOn: string
    records: number
    scoreable: number
    from: string | null
    to: string | null
    accuracy: number | null
    brier: number | null
    logLoss: number | null
    note: string
  }
  source: {
    name: string
    url: string
    recordUrl: string
    doi: string
    studyUrl: string
    licence: string
    licenceUrl: string
    credit: string
    publishedOn: string
    downloadedOn: string
    bytes: number
    md5: string
    sha256: string
  }
  fileCoverage: {
    dataRows: number
    rejected: Record<string, number>
    byFormatLabel: Record<string, number>
    byGender: Record<string, number>
  }
  devig: {
    method: string
    appliedToThisFile: false
    reason: string
    tests: string
  }
  draws: string
  matching: MatchTallies & {
    rules: string[]
    matchedOnOrBeforeStoredTo: number
  }
  booksOnMatched: { min: number; max: number; mean: number }
  overlap: OverlapScore
}

export function renderMarketReport(report: MarketBenchmark): string {
  const overlap = report.overlap
  const difference = overlap.logLossDifference
  const lines: string[] = []
  lines.push('# Cricket forecast against pre-match closing prices')
  lines.push('')
  lines.push(`${MARKET_DISCLAIMER}.`)
  lines.push('')
  lines.push(`Responsible gambling: [BeGambleAware](${MARKET_DISCLAIMER_URL}).`)
  lines.push('')
  lines.push(
    'This is an offline methodology check. It is not a tip, and it is not loaded by the public site. The site still shows probabilities only. `src/lib/indexing.ts` is unchanged.',
  )
  lines.push('')
  lines.push(`Run on **${report.generatedOn}** with \`${report.command}\`. Unrounded figures are in \`data/backtests/market-benchmark.json\`.`)
  lines.push('')
  lines.push('## What was compared')
  lines.push('')
  lines.push(report.model.note)
  lines.push('')
  lines.push(verdict(difference.point, difference.low, difference.high))
  lines.push('')
  lines.push(
    `Paired log-loss difference (model minus market) on ${overlap.counted} matches: **${fmt(difference.point)}**. Bootstrap 95% interval, ${difference.samples} resamples, seed ${difference.seed}: **${fmt(difference.low)}** to **${fmt(difference.high)}**. ${difference.method}`,
  )
  lines.push('')
  lines.push(
    `On ${overlap.modelCloser} matches the model's log loss was lower. On ${overlap.marketCloser} the market's was lower. ${overlap.logLossTie} were level at the comparison tolerance.`,
  )
  if (
    overlap.model.logLoss != null &&
    overlap.coin.logLoss != null &&
    overlap.model.logLoss > overlap.coin.logLoss
  ) {
    lines.push('')
    lines.push(
      `On this overlap the model's log loss is also higher than the coin flip: ${fmt(overlap.model.logLoss)} against ${fmt(overlap.coin.logLoss)}.`,
    )
  }
  lines.push('')
  lines.push('## Overlap')
  lines.push('')
  lines.push(metricsTable(overlap))
  lines.push('')
  lines.push(
    'Log loss is the mean of −ln(p) on the actual winner, with p floored at 1e-15, the same floor as `src/lib/predictions/metrics.ts`. Accuracy is a sole pick: the unique highest probability has to be the winner, and a tie for the highest probability scores 0. Brier is the multiclass score, the sum of squared errors across outcomes. A two-way coin flip scores 0.5. The study that published this file reports a one-probability squared error, which is half of that two-way multiclass score when the two probabilities add to 1.',
  )
  lines.push('')
  lines.push(
    '“Home team wins” puts probability 1 on the venue home side stored in `cricket.json`, and 1/2 when that file has no home side. That is a hard pick, separate from the walk-forward home rate in the stored backtest report. “Higher-rated team wins” puts probability 1 on the higher pre-match site Elo (`forecast.ratings[].rating` from the 0.2.0 walk-forward). Equal Elos, within 1e-6, split both sides. A miss on either hard pick is charged the 1e-15 floor, which is why those log losses are large. The same rule produces the stored report’s “Higher engine rating” row.',
  )
  lines.push('')
  lines.push(`Venue home side named on ${overlap.homeIdentified} of ${overlap.counted} matched matches.`)
  lines.push('')
  lines.push('### By format')
  lines.push('')
  for (const [format, metrics] of Object.entries(overlap.byFormatMetrics)) {
    lines.push(`#### ${formatLabel(format)} (${metrics.model.counted})`)
    lines.push('')
    lines.push(metricsTable(metrics))
    lines.push('')
  }
  lines.push('### Calibration')
  lines.push('')
  lines.push(
    'Bins are the forecast probability of the highest outcome, in steps of 0.1. Observed frequency is how often that outcome won. The highest outcome is the first maximum when two probabilities are equal, which is the rule in `aggregateMetrics`. A sole-pick tie still scores 0 for accuracy.',
  )
  lines.push('')
  lines.push('#### Model')
  lines.push('')
  lines.push(calibrationTable(overlap.model.calibration))
  lines.push('')
  lines.push('#### Market')
  lines.push('')
  lines.push(calibrationTable(overlap.market.calibration))
  lines.push('')
  for (const [format, metrics] of Object.entries(overlap.byFormatMetrics)) {
    lines.push(`#### ${formatLabel(format)}, model`)
    lines.push('')
    lines.push(calibrationTable(metrics.model.calibration))
    lines.push('')
    lines.push(`#### ${formatLabel(format)}, market`)
    lines.push('')
    lines.push(calibrationTable(metrics.market.calibration))
    lines.push('')
  }
  lines.push('## Source')
  lines.push('')
  lines.push(`Downloaded **${report.source.downloadedOn}** from ${report.source.url}`)
  lines.push('')
  lines.push(`- Record: ${report.source.recordUrl}`)
  lines.push(`- DOI: ${report.source.doi}`)
  lines.push(`- Study: ${report.source.studyUrl}`)
  lines.push(`- Licence: ${report.source.licence} (${report.source.licenceUrl}). Zenodo \`license.id\` is \`cc-by-4.0\`.`)
  lines.push(`- Credit: ${report.source.credit}`)
  lines.push(`- Zenodo publication date: ${report.source.publishedOn}`)
  lines.push(`- Bytes: ${report.source.bytes}`)
  lines.push(`- MD5: \`${report.source.md5}\``)
  lines.push(`- SHA-256: \`${report.source.sha256}\``)
  lines.push('')
  lines.push(
    'CC BY 4.0 allows redistribution with that credit. This repository stores the aggregate scores only. The CSV is written under `data/backtests/cache/`, which git ignores.',
  )
  lines.push('')
  lines.push(`The file has ${report.fileCoverage.dataRows} data rows.`)
  lines.push('')
  lines.push(countTable('Format label', report.fileCoverage.byFormatLabel))
  lines.push('')
  lines.push(countTable('Gender', report.fileCoverage.byGender))
  lines.push('')
  if (Object.keys(report.fileCoverage.rejected).length > 0) {
    lines.push(countTable('Rejected rows', report.fileCoverage.rejected))
    lines.push('')
  }
  lines.push(
    `On the matched rows, the number of books averaged is ${report.booksOnMatched.min}–${report.booksOnMatched.max}, mean ${fmt(report.booksOnMatched.mean, 2)}.`,
  )
  lines.push('')
  lines.push('## How the prices were turned into probabilities')
  lines.push('')
  lines.push(report.devig.reason)
  lines.push('')
  lines.push(report.devig.method)
  lines.push('')
  lines.push(report.devig.tests)
  lines.push('')
  lines.push('## Draws, ties and Tests')
  lines.push('')
  lines.push(report.draws)
  lines.push('')
  lines.push('## Matching')
  lines.push('')
  for (const rule of report.matching.rules) lines.push(`- ${rule}`)
  lines.push('')
  lines.push('| | Count |')
  lines.push('| --- | ---: |')
  lines.push(`| Men's international rows in the file | ${report.matching.internationalMen} |`)
  lines.push(`| Of those, inside the cricket.json window | ${report.matching.insideWindow} |`)
  lines.push(`| Matched | ${report.matching.matched} |`)
  lines.push(`| No backtest match | ${report.matching.noCandidate} |`)
  lines.push(`| No match, dated before the window | ${report.matching.noCandidateBeforeWindow} |`)
  lines.push(`| No match, dated after the window | ${report.matching.noCandidateAfterWindow} |`)
  lines.push(`| More than one backtest match | ${report.matching.ambiguousBacktest} |`)
  lines.push(`| More than one odds row for one match | ${report.matching.ambiguousOdds} |`)
  lines.push(`| Result disagreed | ${report.matching.resultDisagree} |`)
  lines.push(`| Scoreable backtest rows | ${report.matching.backtestScoreable} |`)
  lines.push('')
  lines.push(countTable('Matched by format', report.matching.matchedByFormat))
  lines.push('')
  lines.push(countTable('Scoreable backtest rows by format', report.matching.backtestScoreableByFormat))
  lines.push('')
  lines.push(countTable('Matched result labels', report.matching.matchedResultLabels))
  lines.push('')
  const rate = report.matching.backtestScoreable === 0 ? null : report.matching.matched / report.matching.backtestScoreable
  const windowRate = report.matching.insideWindow === 0 ? null : report.matching.matched / report.matching.insideWindow
  lines.push(
    `Match rate against every scoreable row in the current cricket file: ${fmt(rate, 4)} (${report.matching.matched} / ${report.matching.backtestScoreable}). Match rate against men's international rows inside the file's window: ${fmt(windowRate, 4)} (${report.matching.matched} / ${report.matching.insideWindow}).`,
  )
  lines.push('')
  lines.push(
    `${report.matching.matchedOnOrBeforeStoredTo} of the ${report.matching.matched} matched matches are dated on or before ${report.storedReport.to ?? 'the stored report end'}, the last day of the stored full-sample report.`,
  )
  lines.push('')
  lines.push('## The match list and the stored walk-forward')
  lines.push('')
  lines.push(
    `\`${report.cricsheet.file}\`, checked ${report.cricsheet.checkedOn}, window ${report.cricsheet.window.from} to ${report.cricsheet.window.to}. ${report.cricsheet.records} records, ${report.cricsheet.scoreable} scoreable. ${report.cricsheet.licence}`,
  )
  lines.push('')
  lines.push(
    `Stored \`${report.storedReport.file}\` (${report.storedReport.methodology}, checked ${report.storedReport.checkedOn}) scores ${report.storedReport.scoreable} matches from ${report.storedReport.from} to ${report.storedReport.to}. Accuracy ${fmt(report.storedReport.accuracy)}, multiclass Brier ${fmt(report.storedReport.brier)}, log loss ${fmt(report.storedReport.logLoss)}. ${report.storedReport.note}`,
  )
  lines.push('')
  lines.push('## Other sources that were checked and not used')
  lines.push('')
  lines.push(sourcesChecked())
  lines.push('')
  return `${lines.join('\n')}\n`
}

function verdict(point: number, low: number, high: number): string {
  const coversZero = low <= 0 && high >= 0
  const direction =
    point > 0
      ? `The market's mean log loss is lower by ${fmt(point)}.`
      : point < 0
        ? `The model's mean log loss is lower by ${fmt(-point)}.`
        : 'The mean log losses are equal.'
  const interval = coversZero
    ? 'The bootstrap interval contains zero, so this sample does not separate the two mean log losses.'
    : point > 0
      ? 'The bootstrap interval is entirely above zero, so the market’s lower log loss shows up across the resamples.'
      : 'The bootstrap interval is entirely below zero, so the model’s lower log loss shows up across the resamples.'
  return `${direction} ${interval}`
}

function metricsTable(block: {
  model: SeriesMetrics
  market: SeriesMetrics
  coin: SeriesMetrics
  home: SeriesMetrics
  homeWhereIdentified?: SeriesMetrics
  higherRated: SeriesMetrics
}): string {
  const rows: [string, SeriesMetrics][] = [
    ['Model 0.2.0-draft', block.model],
    ['Market, margin removed', block.market],
    ['Coin flip', block.coin],
    ['Home team wins', block.home],
  ]
  if (block.homeWhereIdentified) rows.push(['Home team wins, home matches only', block.homeWhereIdentified])
  rows.push(['Higher-rated team wins (pre-match site Elo)', block.higherRated])
  return markdownTable(
    ['', 'n', 'Accuracy', 'Brier', 'Log loss', 'Mean p(winner)'],
    rows.map(([name, metrics]) => [
      name,
      String(metrics.counted),
      fmt(metrics.accuracy),
      fmt(metrics.brier),
      fmt(metrics.logLoss),
      fmt(metrics.meanProbabilityOfActual),
    ]),
  )
}

function calibrationTable(buckets: SeriesMetrics['calibration']): string {
  return markdownTable(
    ['Bin', 'Count', 'Mean predicted', 'Observed frequency'],
    buckets.map((bucket) => [bucket.label, String(bucket.count), fmt(bucket.meanPredicted), fmt(bucket.observed)]),
  )
}

function countTable(label: string, counts: Record<string, number>): string {
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  return markdownTable(
    [label, 'Count'],
    entries.map(([name, count]) => [name, String(count)]),
  )
}

function markdownTable(header: string[], rows: string[][]): string {
  const align = header.map((_, index) => (index === 0 ? '---' : '---:'))
  return [
    `| ${header.join(' | ')} |`,
    `| ${align.join(' | ')} |`,
    ...rows.map((row) => `| ${row.join(' | ')} |`),
  ].join('\n')
}

function fmt(value: number | null | undefined, digits = 6): string {
  if (value == null || !Number.isFinite(value)) return 'n/a'
  return value.toFixed(digits)
}

function formatLabel(format: string): string {
  if (format === 'odi') return 'ODI'
  if (format === 't20') return 'T20I'
  if (format === 'test') return 'Test'
  return format
}

function sourcesChecked(): string {
  return [
    'These were read on 6 December 2026. None of them is the file this benchmark scores.',
    '',
    '**The Odds API** ([historical odds](https://the-odds-api.com/historical-odds-data/), [terms](https://the-odds-api.com/terms-and-conditions.html), last updated 31 August 2026). Historical snapshots need a paid plan and an API key. The terms forbid reselling or redistributing the feed as a standalone data product, and they allow a registered user to store the data and to publish derived research. Cricket history on their coverage table starts in 2020 for Tests and ODIs and on 10 August 2022 for international T20s. The static homepage lists plan sizes 20K, 100K and 5M and does not include dollar prices in the HTML fetched that day. This run did not create an account. The WorkflowHub catalogue for the Bet Better CSVs says the closing moneylines come from this API. The scored file is Bet Better’s CC BY derivative, not a download from the API.',
    '',
    '**Betfair Historical Data.** The [data scientists’ guide](https://betfair-datascientists.github.io/data/usingHistoricDataSite/) says the archive needs a Betfair login, including the free Basic tier (one-minute last traded price, no volume), which still goes through a purchase step. Advanced and Pro are paid; that page does not list a flat price. These are exchange trades, not a fixed pre-match book. The legal terms sit behind the login, so this run did not verify a redistribution clause from the contract itself.',
    '',
    '**YorkerAPI** ([pricing](https://yorkerapi.com/pricing), fetched 6 December 2026). An account is required. The free allowance is 500 credits a month. `get_odds` costs 5 credits a call. Paid plans on that page are $19 a month (10,000 credits), $49 (30,000), $149 (125,000) and $299 (300,000). Their coverage note says per-sportsbook match-winner prices from mid-2020, including internationals. The free month does not cover a full history, and the terms on that page forbid passing the data on as a dataset. Not used.',
    '',
    '**OddsPortal.** The [terms PDF](https://backend.oddsportal.com/files/tou_2_web_en_v2.pdf) limits the site to personal use, forbids automated requests, and forbids scraping or extracting a substantial part of the database without consent. Not used.',
    '',
    '**Kaggle** `eddieglush/closing-odds-vs-results-14-sports-leagues` is the same Bet Better study, marked CC BY 4.0. Downloading it asks for a Kaggle account. The Zenodo record of the same file does not.',
    '',
    '**Zenodo 10.5281/zenodo.22986085**, Bet Better Market Prices Dataset 2026, is also CC BY 4.0 and does contain a `bookmaker_price` column. The record covers 6,131 markets from 18 May 2025 to 18 September 2026 across 12 sports. The file downloaded while checking (MD5 `8e1341df20a0ca84321c2f5854de5965`, the Zenodo checksum) has 43 cricket rows, and the first is a Hundred match rather than a men’s international in this backtest. It was not scored.',
    '',
    '**football-data.co.uk.** `notes.txt`, fetched 6 December 2026, is a football results and odds schema. `data.php` says the files are for league match prediction. There is no cricket file. Not used.',
    '',
    '**Cricsheet** ([downloads](https://cricsheet.org/downloads/), fetched 6 December 2026) publishes match files and does not list an odds download. The match list in this repo stays under the ODC-By credit already stored on `data/backtests/cricket.json`.',
    '',
    '**Sportmonks** terms, read the same day, require an account and forbid reproduction or redistribution of their data without written consent. Not used. A current price was not taken from a pricing page.',
  ].join('\n')
}
