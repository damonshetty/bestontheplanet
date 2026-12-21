import { describe, expect, it } from 'vitest'

import { MARKET_DISCLAIMER, renderMarketReport, type MarketBenchmark } from './report'
import { scoreOverlap, type OverlapRow } from './score'

describe('market report', () => {
  it('prints the measured log loss, the licence and the disclaimer, and no per-match names', () => {
    const rows: OverlapRow[] = [
      {
        format: 'odi',
        model: [0.25, 0.75],
        market: [0.4, 0.6],
        coin: [0.5, 0.5],
        home: [0.5, 0.5],
        higherRated: [0, 1],
        actualIndex: 1,
        homeIdentified: false,
      },
    ]
    const overlap = scoreOverlap(rows)
    const report: MarketBenchmark = {
      schema: 'market-benchmark/1',
      publication: 'backtest-only',
      publicSite: false,
      disclaimer: MARKET_DISCLAIMER,
      disclaimerUrl: 'https://www.begambleaware.org/',
      generatedOn: '2026-12-06',
      command: 'npm run benchmark:market',
      model: {
        methodology: '0.2.0-draft',
        code: 'methods.cricket',
        note: 'Recomputed on the overlap.',
      },
      cricsheet: {
        file: 'data/backtests/cricket.json',
        checkedOn: '2026-12-01',
        licence: 'Contains information from Cricsheet.',
        records: 1,
        scoreable: 1,
        window: { from: '2023-10-01', to: '2026-12-01' },
      },
      storedReport: {
        file: 'data/backtests/report.json',
        methodology: '0.2.0-draft',
        checkedOn: '2026-10-25',
        records: 2233,
        scoreable: 2177,
        from: '2023-10-01',
        to: '2026-10-14',
        accuracy: 0.5976113918236104,
        brier: 0.4625781780119415,
        logLoss: 0.6545176191043033,
        note: 'Stored full sample.',
      },
      source: {
        name: 'cricket_2023_2026_closing_prices_vs_results.csv',
        url: 'https://zenodo.org/api/records/23825718/files/cricket_2023_2026_closing_prices_vs_results.csv/content',
        recordUrl: 'https://zenodo.org/records/23825718',
        doi: 'https://doi.org/10.5281/zenodo.23825718',
        studyUrl: 'https://betbetter.world/studies/cricket-favourites-2023-2026',
        licence: 'CC BY 4.0',
        licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
        credit: 'Edward Glush, Bet Better.',
        publishedOn: '2026-10-31',
        downloadedOn: '2026-12-06',
        bytes: 42405,
        md5: '7e19e825c50c6421618bda94c5eb2ff2',
        sha256: '546b3479323d96925a44eeb67d723456f0210d17824fe3841beb02ea79393960',
      },
      fileCoverage: {
        dataRows: 1,
        rejected: {},
        byFormatLabel: { 'One-day internationals (ODI)': 1 },
        byGender: { Men: 1 },
      },
      devig: {
        method: 'Proportional normalisation.',
        appliedToThisFile: false,
        reason: 'The file already stores the scaled probability.',
        tests: 'devig.test.ts',
      },
      draws: 'No Test price in the file.',
      matching: {
        rules: ['Exact date, format and team names.'],
        internationalMen: 1,
        insideWindow: 1,
        matched: 1,
        noCandidate: 0,
        noCandidateBeforeWindow: 0,
        noCandidateAfterWindow: 0,
        ambiguousBacktest: 0,
        ambiguousOdds: 0,
        resultDisagree: 0,
        backtestScoreable: 1,
        backtestScoreableByFormat: { odi: 1 },
        matchedByFormat: { odi: 1 },
        matchedResultLabels: { winner: 1 },
        matchedHomeIdentified: 0,
        matchedOnOrBeforeStoredTo: 1,
      },
      booksOnMatched: { min: 5, max: 8, mean: 6.5 },
      overlap,
    }
    const markdown = renderMarketReport(report)
    expect(markdown).toContain(MARKET_DISCLAIMER)
    expect(markdown).toContain('https://www.begambleaware.org/')
    expect(markdown).toContain('CC BY 4.0')
    expect(markdown).toContain('546b3479323d96925a44eeb67d723456f0210d17824fe3841beb02ea79393960')
    expect(markdown).toContain(overlap.model.logLoss?.toFixed(6))
    expect(markdown).toContain('2177')
    expect(markdown).not.toContain('decimalOdds')
    expect(overlap.model.logLoss).toBeCloseTo(-Math.log(0.75), 12)
    expect(overlap.market.logLoss).toBeCloseTo(-Math.log(0.6), 12)
  })
})
