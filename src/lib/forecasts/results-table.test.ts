import { describe, expect, it } from 'vitest'

import { FORECASTS } from './public'
import { multiclassBrier, logLoss as outcomeLogLoss } from '@/lib/predictions/metrics'

import {
  brierComparisonText,
  clearedResultQuery,
  COIN_FLIP_TWO_WAY_BRIER,
  COIN_FLIP_TWO_WAY_LOG_LOSS,
  COIN_PICK_RATE,
  confidenceGapText,
  DEFAULT_RESULT_QUERY,
  favouriteWinRateText,
  filterResultRows,
  filtersActive,
  hitRateComparisonText,
  hitRateText,
  isScored,
  isUnscoredDraw,
  logLossComparisonText,
  meanFavouriteText,
  paginateResults,
  parseResultQuery,
  resolveResultQuery,
  resultFilterOptions,
  resultWindow,
  serializeResultQuery,
  SMALL_SAMPLE_BELOW,
  summariseResults,
  summaryNotes,
  toResultRows,
  uniqueFavouriteProbability,
  unscoredDrawIds,
  withResultQuery,
  type DrawRecord,
  type LockedForecast,
  type ResultRow,
} from './results-table'
import { loadTestDrawRecords } from './unscored-draws'

function row(partial: Partial<ResultRow> & Pick<ResultRow, 'id'>): ResultRow {
  return {
    sport: 'cricket',
    competition: 'Tour',
    fixture: 'A vs B',
    teams: ['A', 'B'],
    format: 'odi',
    venue: null,
    startsAt: '2026-11-01T00:00:00.000Z',
    day: '2026-11-01',
    modelVersion: '0.2.0-draft',
    probabilities: [
      { id: 'A', probability: 0.6 },
      { id: 'B', probability: 0.4 },
    ],
    correct: null,
    logLoss: null,
    brier: null,
    drawn: false,
    ...partial,
  }
}

const sample: ResultRow[] = [
  row({ id: 'india', fixture: 'New Zealand vs India', teams: ['New Zealand', 'India'], competition: 'India tour', day: '2026-11-02', correct: true, logLoss: 0.4 }),
  row({ id: 'wind', fixture: 'Namibia vs Ireland', teams: ['Namibia', 'Ireland'], competition: 'Ireland tour', venue: 'Windhoek', day: '2026-11-03', correct: false, logLoss: 0.8 }),
  row({ id: 'draw', fixture: 'Bangladesh vs West Indies', teams: ['Bangladesh', 'West Indies'], format: 'test', competition: 'Test series', day: '2026-11-05', drawn: true }),
  row({ id: 'open', fixture: 'England vs Australia', teams: ['England', 'Australia'], format: 't20', competition: 'Ashes', day: '2026-12-01' }),
  row({ id: 'chess', sport: 'chess', fixture: 'White vs Black', teams: ['White', 'Black'], format: null, competition: 'Candidates', day: '2026-11-08', correct: true, logLoss: 0.2 }),
]

describe('forecast result filters', () => {
  it('matches a team on part of a name, ignoring case, and ignores the venue', () => {
    expect(filterResultRows(sample, { ...DEFAULT_RESULT_QUERY, team: 'INDIA' }).map((item) => item.id)).toEqual(['india'])
    expect(filterResultRows(sample, { ...DEFAULT_RESULT_QUERY, team: 'zeal' }).map((item) => item.id)).toEqual(['india'])
    expect(filterResultRows(sample, { ...DEFAULT_RESULT_QUERY, team: 'wind' })).toEqual([])
  })

  it('filters sport, competition, an inclusive date range, status and outcome', () => {
    const query = {
      ...DEFAULT_RESULT_QUERY,
      sport: 'cricket',
      comp: 'India tour',
      from: '2026-11-02',
      to: '2026-11-02',
      status: 'completed' as const,
      outcome: 'hit' as const,
    }
    expect(filterResultRows(sample, query).map((item) => item.id)).toEqual(['india'])
    expect(filterResultRows(sample, { ...DEFAULT_RESULT_QUERY, from: '2026-11-05', to: '2026-11-05' }).map((item) => item.id)).toEqual(['draw'])
    expect(filterResultRows(sample, { ...DEFAULT_RESULT_QUERY, status: 'completed' }).map((item) => item.id)).toEqual(['india', 'wind', 'draw', 'chess'])
    expect(filterResultRows(sample, { ...DEFAULT_RESULT_QUERY, status: 'scheduled' }).map((item) => item.id)).toEqual(['open'])
    expect(filterResultRows(sample, { ...DEFAULT_RESULT_QUERY, outcome: 'miss' }).map((item) => item.id)).toEqual(['wind'])
    expect(filterResultRows(sample, { ...DEFAULT_RESULT_QUERY, outcome: 'hit' }).map((item) => item.id)).toEqual(['india', 'chess'])
  })

  it('leaves a drawn match out of hit and miss', () => {
    expect(filterResultRows(sample, { ...DEFAULT_RESULT_QUERY, outcome: 'hit' }).some((item) => item.id === 'draw')).toBe(false)
    expect(filterResultRows(sample, { ...DEFAULT_RESULT_QUERY, outcome: 'miss' }).some((item) => item.id === 'draw')).toBe(false)
  })

  it('builds each list from the rows, so an empty sport or outcome is absent', () => {
    const cricket = sample.filter((item) => item.sport === 'cricket' && item.id !== 'wind')
    const options = resultFilterOptions(cricket, 'cricket')
    expect(options.sports).toEqual(['cricket'])
    expect(options.competitions).not.toContain('Candidates')
    expect(options.outcomes).toEqual(['hit'])
    expect(resultFilterOptions(sample.filter((item) => item.id === 'open')).statuses).toEqual(['scheduled'])
  })

  it('clears filters back to the full list and keeps the page size', () => {
    const cleared = clearedResultQuery({ ...DEFAULT_RESULT_QUERY, sport: 'cricket', team: 'india', page: 3, size: 50 })
    expect(cleared).toEqual({ ...DEFAULT_RESULT_QUERY, size: 50 })
    expect(filtersActive(cleared)).toBe(false)
    expect(filterResultRows(sample, cleared)).toHaveLength(sample.length)
  })
})

describe('forecast result pages', () => {
  const rows = Array.from({ length: 30 }, (_, index) => row({ id: `r${index + 1}`, day: '2026-11-01' }))

  it('shows 25 rows by default and reports the X–Y of Z window', () => {
    const first = paginateResults(rows, 1, 25)
    expect(first).toMatchObject({ page: 1, pages: 2, total: 30, from: 1, to: 25 })
    expect(first.rows).toHaveLength(25)
    expect(first.rows[0]?.id).toBe('r1')
    const second = paginateResults(rows, 2, 25)
    expect(second).toMatchObject({ page: 2, pages: 2, from: 26, to: 30 })
    expect(second.rows.map((item) => item.id)).toEqual(['r26', 'r27', 'r28', 'r29', 'r30'])
  })

  it('honours a larger page size and clamps an out-of-range page', () => {
    expect(paginateResults(rows, 1, 100)).toMatchObject({ page: 1, pages: 1, from: 1, to: 30, total: 30 })
    expect(paginateResults(rows, 9, 50).page).toBe(1)
    expect(paginateResults([], 4, 25)).toMatchObject({ page: 1, pages: 1, from: 0, to: 0, total: 0, rows: [] })
  })
})

describe('forecast result URL', () => {
  it('round-trips a shareable query and omits defaults', () => {
    const query = {
      ...DEFAULT_RESULT_QUERY,
      sport: 'cricket',
      comp: 'India tour of New Zealand',
      team: 'india',
      from: '2026-11-01',
      to: '2026-11-30',
      status: 'completed' as const,
      outcome: 'hit' as const,
      page: 2,
      size: 50 as const,
    }
    const search = serializeResultQuery(query)
    expect(search).toBe('sport=cricket&comp=India+tour+of+New+Zealand&team=india&from=2026-11-01&to=2026-11-30&status=completed&outcome=hit&page=2&size=50')
    expect(parseResultQuery(`?${search}`)).toEqual(query)
    expect(serializeResultQuery(DEFAULT_RESULT_QUERY)).toBe('')
    expect(parseResultQuery('')).toEqual(DEFAULT_RESULT_QUERY)
  })

  it('falls back when a param is invalid or names something the table does not have', () => {
    const parsed = parseResultQuery('?sport=&size=15&page=0&status=void&outcome=push&from=2026-02-31&to=nope&page=no')
    expect(parsed).toMatchObject({ sport: '', size: 25, page: 1, status: '', outcome: '', from: '', to: '' })
    const resolved = resolveResultQuery('?sport=curling&comp=Missing&status=later&outcome=push&page=9&size=10', sample)
    expect(resolved).toMatchObject({ sport: '', comp: '', status: '', outcome: '', page: 1, size: 25 })
    const scheduled = resolveResultQuery('?status=scheduled&outcome=hit&page=4', sample)
    expect(scheduled).toMatchObject({ status: 'scheduled', outcome: '', page: 1 })
    expect(resultWindow(sample, scheduled).rows.map((item) => item.id)).toEqual(['open'])
  })

  it('drops an outcome that does not apply to scheduled matches', () => {
    const next = withResultQuery({ ...DEFAULT_RESULT_QUERY, outcome: 'hit' }, { status: 'scheduled' })
    expect(next.outcome).toBe('')
    expect(next.page).toBe(1)
    const paged = withResultQuery({ ...DEFAULT_RESULT_QUERY, sport: 'cricket', page: 2 }, { page: 3 })
    expect(paged).toMatchObject({ sport: 'cricket', page: 3 })
  })

  it('resets the page when a filter changes and clamps a page past the end', () => {
    const changed = withResultQuery({ ...DEFAULT_RESULT_QUERY, page: 4 }, { team: 'india' })
    expect(changed.page).toBe(1)
    const resolved = resolveResultQuery('?page=8&size=25', sample)
    expect(resolved.page).toBe(1)
    expect(resultWindow(sample, resolved).total).toBe(sample.length)
  })
})

describe('forecast result summary', () => {
  it('leaves draws out of the hit rate and the log loss', () => {
    const rows = [
      row({ id: 'hit', format: 'test', correct: true, logLoss: 0.5, day: '2026-11-01' }),
      row({ id: 'draw', format: 'test', drawn: true, day: '2026-11-02' }),
    ]
    const test = summariseResults(rows).find((item) => item.id === 'test')
    expect(test).toMatchObject({ scored: 1, hits: 1, hitRate: 1, drawsUnscored: 1, logLoss: 0.5, comparedWithCoinFlip: 'better' })
    expect(test?.logLoss).not.toBeCloseTo((0.5 + 0) / 2)
  })

  it('flags a small sample and uses an em dash when nothing is scored', () => {
    const scored = Array.from({ length: 12 }, (_, index) =>
      row({ id: `odi-${index}`, format: 'odi', correct: index < 8, logLoss: 0.5 }),
    )
    const summary = summariseResults(scored)
    const odi = summary.find((item) => item.id === 'odi')
    const test = summary.find((item) => item.id === 'test')
    expect(odi).toMatchObject({ scored: 12, hits: 8, smallSample: true })
    expect(summaryNotes(odi!)).toContain('n=12, small sample')
    expect(test).toMatchObject({ scored: 0, hits: 0, hitRate: null, logLoss: null, smallSample: false, comparedWithCoinFlip: null })
    expect(hitRateText(test!)).toBe('—')
    expect(hitRateComparisonText(test!)).toBe('—')
    expect(logLossComparisonText(test!)).toBe('—')
    expect(brierComparisonText(test!)).toBe('—')
    expect(meanFavouriteText(test!)).toBe('—')
    expect(confidenceGapText(test!)).toBe('—')
    expect(hitRateText(test!)).not.toContain('0%')
  })

  it('says whether the average log loss is better or worse than a coin flip', () => {
    const worse = summariseResults([row({ id: 't20', format: 't20', correct: false, logLoss: 0.9 })])
    const t20 = worse.find((item) => item.id === 't20')!
    expect(t20.comparedWithCoinFlip).toBe('worse')
    expect(logLossComparisonText(t20)).toBe(`0.900, worse than a coin flip (ln 2 ≈ ${COIN_FLIP_TWO_WAY_LOG_LOSS.toFixed(3)}) by ${(0.9 - COIN_FLIP_TWO_WAY_LOG_LOSS).toFixed(3)}`)
    const same = summariseResults([row({ id: 'same', format: 'odi', correct: true, logLoss: COIN_FLIP_TWO_WAY_LOG_LOSS })])
    expect(same.find((item) => item.id === 'odi')?.comparedWithCoinFlip).toBe('same')
    const full = summariseResults(Array.from({ length: 30 }, (_, index) => row({ id: `n${index}`, correct: true, logLoss: 0.4 })))
    expect(full.find((item) => item.id === 'odi')?.smallSample).toBe(false)
  })

  it('counts every locked row, not a filtered subset', () => {
    const all = summariseResults(sample).find((item) => item.id === 'all')
    const filtered = summariseResults(filterResultRows(sample, { ...DEFAULT_RESULT_QUERY, team: 'india' }))
    expect(all).toMatchObject({ scored: 3, hits: 2, drawsUnscored: 1 })
    expect(filtered.find((item) => item.id === 'all')?.scored).toBe(1)
    expect(all?.label).toBe('All results')
  })

  it('compares the hit rate with a 50% coin pick, separately from log loss', () => {
    const even = summariseResults([
      row({ id: 'hit', format: 'test', correct: true, logLoss: 0.4, brier: 0.2 }),
      row({ id: 'miss', format: 'test', correct: false, logLoss: 0.9, brier: 0.8 }),
    ]).find((item) => item.id === 'test')!
    expect(even.hitRate).toBe(COIN_PICK_RATE)
    expect(even.hitComparedWithCoinPick).toBe('same')
    expect(hitRateComparisonText(even)).toBe('The same as a coin pick (50%)')
    const better = summariseResults([
      row({ id: 'a', correct: true, logLoss: 1.2 }),
      row({ id: 'b', correct: true, logLoss: 1.2 }),
      row({ id: 'c', correct: false, logLoss: 1.2 }),
    ]).find((item) => item.id === 'odi')!
    expect(better.hitComparedWithCoinPick).toBe('better')
    expect(better.comparedWithCoinFlip).toBe('worse')
    expect(hitRateComparisonText(better)).toBe('Better than a coin pick (50%) by 16.7 percentage points')
    expect(logLossComparisonText(better)).toContain('worse than a coin flip')
  })

  it('can pick more winners than a coin and still lose on log loss when it is overconfident', () => {
    const favourite = [
      { id: 'A', probability: 0.8 },
      { id: 'B', probability: 0.2 },
    ]
    const hit = {
      probabilities: favourite,
      correct: true,
      logLoss: outcomeLogLoss([0.8, 0.2], 0),
      brier: multiclassBrier([0.8, 0.2], 0),
    }
    const miss = {
      probabilities: favourite,
      correct: false,
      logLoss: outcomeLogLoss([0.8, 0.2], 1),
      brier: multiclassBrier([0.8, 0.2], 1),
    }
    const built = [
      ...Array.from({ length: 6 }, (_, index) => row({ id: `hit-${index}`, ...hit })),
      ...Array.from({ length: 4 }, (_, index) => row({ id: `miss-${index}`, ...miss })),
    ]
    const summary = summariseResults(built).find((item) => item.id === 'odi')!
    expect(summary.hits / summary.scored).toBeGreaterThan(COIN_PICK_RATE)
    expect(summary.hitComparedWithCoinPick).toBe('better')
    expect(summary.meanFavouriteProbability).toBeCloseTo(0.8, 12)
    expect(summary.favouriteWinRate).toBeCloseTo(0.6, 12)
    expect(summary.confidenceGap).toBeCloseTo(0.2, 12)
    expect(confidenceGapText(summary)).toBe('+20.0 percentage points')
    expect(summary.comparedWithCoinFlip).toBe('worse')
    expect(summary.logLoss).toBeGreaterThan(COIN_FLIP_TWO_WAY_LOG_LOSS)
    expect(summary.brier).toBeGreaterThan(COIN_FLIP_TWO_WAY_BRIER)
    expect(summary.brierComparedWithCoinFlip).toBe('worse')
    expect(summary.calibration.reduce((sum, bin) => sum + bin.count, 0)).toBe(summary.scored)
    const bin = summary.calibration.find((item) => item.lower === 0.8)!
    expect(bin.count).toBe(10)
    expect(bin.meanPredicted).toBeCloseTo(0.8, 12)
    expect(bin.observed).toBeCloseTo(0.6, 12)
  })

  it('leaves a tied favourite out of the confidence average and the bins', () => {
    const tied = row({
      id: 'tie',
      correct: false,
      logLoss: 0.7,
      brier: 0.5,
      probabilities: [
        { id: 'A', probability: 0.5 },
        { id: 'B', probability: 0.5 },
      ],
    })
    expect(uniqueFavouriteProbability(tied.probabilities)).toBeNull()
    const summary = summariseResults([tied]).find((item) => item.id === 'odi')!
    expect(summary.scored).toBe(1)
    expect(summary.favouriteScored).toBe(0)
    expect(summary.meanFavouriteProbability).toBeNull()
    expect(summary.confidenceGap).toBeNull()
    expect(summary.calibration).toEqual([])
    expect(summaryNotes(summary)).toContain('Unique favourite on 0 of 1')
    expect(summary.brier).toBeCloseTo(0.5, 12)
    expect(brierComparisonText(summary)).toContain('the same as a coin flip')
  })
})

describe('published forecast rows', () => {
  const draws = loadTestDrawRecords()
  const locked = FORECASTS.locked as unknown as LockedForecast[]
  const ids = unscoredDrawIds(locked, draws)
  const rows = toResultRows(locked, ids)

  it('marks every drawn Test and no scored match', () => {
    expect(ids.size).toBeGreaterThan(0)
    for (const id of ids) {
      const row = rows.find((item) => item.id === id)
      expect(row?.format).toBe('test')
      expect(row?.drawn).toBe(true)
      expect(row?.correct).toBeNull()
      expect(row?.logLoss).toBeNull()
    }
    expect(rows.filter((item) => item.drawn && item.correct != null)).toEqual([])
    expect(rows.filter(isScored).some((item) => ids.has(item.id))).toBe(false)
  })

  it('matches the stored track record and keeps draws out of it', () => {
    const summary = summariseResults(rows)
    const all = summary.find((item) => item.id === 'all')!
    const scored = rows.filter(isScored)
    const hits = scored.filter((item) => item.correct).length
    expect(all.scored).toBe(scored.length)
    expect(all.hits).toBe(hits)
    expect(all.drawsUnscored).toBe(rows.filter(isUnscoredDraw).length)
    expect(all.scored).toBe(FORECASTS.scored)
    expect(all.hitRate).toBeCloseTo(hits / all.scored, 12)
    const cricketScored = scored.filter((item) => item.sport === 'cricket')
    expect(cricketScored.length).toBe(FORECASTS.trackRecord.cricket?.n)
    expect(cricketScored.reduce((sum, item) => sum + (item.logLoss ?? 0), 0) / cricketScored.length).toBeCloseTo(
      FORECASTS.trackRecord.cricket?.logLoss ?? 0,
      6,
    )
    expect(all.logLoss).toBeCloseTo(scored.reduce((sum, item) => sum + (item.logLoss ?? 0), 0) / scored.length, 12)
    expect(all.smallSample).toBe(all.scored > 0 && all.scored < SMALL_SAMPLE_BELOW)
    const coin =
      all.logLoss == null
        ? null
        : all.logLoss < COIN_FLIP_TWO_WAY_LOG_LOSS - 1e-12
          ? 'better'
          : all.logLoss > COIN_FLIP_TWO_WAY_LOG_LOSS + 1e-12
            ? 'worse'
            : 'same'
    expect(all.comparedWithCoinFlip).toBe(coin)
    for (const format of ['odi', 't20', 'test'] as const) {
      const group = rows.filter((item) => item.format === format)
      const groupScored = group.filter(isScored)
      expect(summary.find((item) => item.id === format)).toMatchObject({
        scored: groupScored.length,
        hits: groupScored.filter((item) => item.correct).length,
        drawsUnscored: group.filter(isUnscoredDraw).length,
      })
    }
    const tests = summary.find((item) => item.id === 'test')!
    expect(summaryNotes(tests)).toContain(`Draws (unscored): ${tests.drawsUnscored}`)
    expect(hitRateText(tests)).not.toBe('—')
    expect(tests.drawsUnscored).toBe(ids.size)
  })

  it('computes confidence and calibration from the locked probabilities', () => {
    const summary = summariseResults(rows)
    for (const format of ['odi', 't20', 'test', 'all'] as const) {
      const group = summary.find((item) => item.id === format)!
      const scored = rows.filter((item) => (format === 'all' || item.format === format) && isScored(item))
      const favourites = scored.flatMap((item) => {
        const predicted = uniqueFavouriteProbability(item.probabilities)
        return predicted == null ? [] : [{ predicted, hit: item.correct ? 1 : 0, brier: item.brier }]
      })
      expect(group.favouriteScored).toBe(favourites.length)
      if (favourites.length === 0) {
        expect(group.meanFavouriteProbability).toBeNull()
        expect(group.calibration).toEqual([])
        continue
      }
      const mean = favourites.reduce((sum, item) => sum + item.predicted, 0) / favourites.length
      const won = favourites.reduce((sum, item) => sum + item.hit, 0) / favourites.length
      expect(group.meanFavouriteProbability).toBeCloseTo(mean, 12)
      expect(group.favouriteWinRate).toBeCloseTo(won, 12)
      expect(group.confidenceGap).toBeCloseTo(mean - won, 12)
      expect(meanFavouriteText(group)).toBe(`${(mean * 100).toFixed(1)}%`)
      expect(favouriteWinRateText(group)).toBe(`${(won * 100).toFixed(1)}%`)
      expect(hitRateText(group)).toBe(`${((group.hits / group.scored) * 100).toFixed(1)}%`)
      const brier = favourites.reduce((sum, item) => sum + (item.brier ?? 0), 0) / favourites.length
      expect(group.brier).toBeCloseTo(brier, 12)
      expect(group.brierBaseline).toBe(COIN_FLIP_TWO_WAY_BRIER)
      expect(group.calibration.reduce((sum, bin) => sum + bin.count, 0)).toBe(favourites.length)
      for (const bin of group.calibration) {
        const counted = favourites.filter((item) => {
          const index = Math.min(9, Math.max(0, Math.floor(item.predicted * 10)))
          return Math.abs(index / 10 - bin.lower) < 1e-9
        })
        expect(bin.count).toBe(counted.length)
        expect(bin.meanPredicted).toBeCloseTo(counted.reduce((sum, item) => sum + item.predicted, 0) / counted.length, 12)
        expect(bin.observed).toBeCloseTo(counted.reduce((sum, item) => sum + item.hit, 0) / counted.length, 12)
      }
    }
    const all = summary.find((item) => item.id === 'all')!
    expect(all.brier).toBeCloseTo(FORECASTS.trackRecord.cricket?.brier ?? NaN, 5)
    expect(all.hitComparedWithCoinPick).not.toBeNull()
    expect(all.comparedWithCoinFlip).not.toBeNull()
  })

  it('does not treat a tie or a no-result as a Test draw', () => {
    const records: DrawRecord[] = [
      { eventDate: '2026-11-05', cricketFormat: 'odi', personId: 'Bangladesh', opponentId: 'West Indies', outcome: 'draw' },
      { eventDate: '2026-11-05', cricketFormat: 'test', personId: 'Bangladesh', opponentId: 'West Indies', outcome: null },
    ]
    expect(unscoredDrawIds(locked, records).size).toBe(0)
  })
})
