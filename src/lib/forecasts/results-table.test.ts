import { describe, expect, it } from 'vitest'

import { FORECASTS } from './public'
import {
  clearedResultQuery,
  COIN_FLIP_TWO_WAY_LOG_LOSS,
  DEFAULT_RESULT_QUERY,
  filterResultRows,
  filtersActive,
  calibrationBinLabel,
  checkedOnText,
  confidenceGapPoints,
  confidenceText,
  hitRateText,
  isScored,
  isUnscoredDraw,
  occupiedCalibrationBins,
  paginateResults,
  parseResultQuery,
  resolveResultQuery,
  resultFilterOptions,
  resultWindow,
  serializeResultQuery,
  sortResultRowsNewestFirst,
  SMALL_SAMPLE_BELOW,
  sportCountText,
  startMonthScoreText,
  startMonthScores,
  summariseResults,
  summaryNotes,
  technicalScoreText,
  toResultRows,
  unscoredDrawIds,
  unscoredScoreText,
  winnerComparisonText,
  withResultQuery,
  type DrawRecord,
  type LockedForecast,
  type ResultRow,
} from './results-table'
import { forecastResultRows, lockedForecasts } from './locked-rows'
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

  it('locks the sport on a dedicated sport page query', () => {
    const resolved = resolveResultQuery('?sport=chess&team=india', sample, 'cricket')
    expect(resolved.sport).toBe('cricket')
    expect(filterResultRows(sample, resolved).every((row) => row.sport === 'cricket')).toBe(true)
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

function newestFirstIds(rows: readonly ResultRow[]): string[] {
  return sortResultRowsNewestFirst(rows).map((item) => item.id)
}

describe('forecast result newest-first order', () => {
  it('puts the latest start first and keeps same-day fixtures A–Z, then id', () => {
    const mixed = [
      row({ id: 'early', fixture: 'Z vs A', startsAt: '2026-11-01T10:00:00.000Z', day: '2026-11-01' }),
      row({ id: 'late-b', fixture: 'B vs C', startsAt: '2026-12-20T00:00:00.000Z', day: '2026-12-20' }),
      row({ id: 'late-a', fixture: 'A vs B', startsAt: '2026-12-20T00:00:00.000Z', day: '2026-12-20' }),
      row({ id: 'same-id-b', fixture: 'Same vs Same', startsAt: '2026-12-20T00:00:00.000Z', day: '2026-12-20' }),
      row({ id: 'same-id-a', fixture: 'Same vs Same', startsAt: '2026-12-20T00:00:00.000Z', day: '2026-12-20' }),
    ]
    expect(newestFirstIds(mixed)).toEqual(['late-a', 'late-b', 'same-id-a', 'same-id-b', 'early'])
  })

  it('pages cricket and chess from the newest locked match', () => {
    for (const sport of ['cricket', 'chess'] as const) {
      const rows = forecastResultRows(sport)
      const locked = lockedForecasts(sport)
      expect(rows.map((item) => item.id)).toEqual(newestFirstIds(rows))
      const newestLocked = [...locked].sort(
        (a, b) => b.startsAt.localeCompare(a.startsAt) || a.fixture.localeCompare(b.fixture) || a.id.localeCompare(b.id),
      )[0]
      expect(rows[0]?.id).toBe(newestLocked?.id)
      expect(rows.at(-1)?.startsAt).toBe(locked[0]?.startsAt)

      const first = resultWindow(rows, { ...DEFAULT_RESULT_QUERY, sport })
      expect(first.page).toBe(1)
      expect(first.rows.map((item) => item.id)).toEqual(rows.slice(0, first.rows.length).map((item) => item.id))
      expect(first.rows[0]?.id).toBe(rows[0]?.id)
      expect(first.rows.every((item, index) => index === 0 || (first.rows[index - 1]?.startsAt ?? '') >= item.startsAt)).toBe(true)
      if (rows.length > 25) {
        expect(first).toMatchObject({ pages: Math.ceil(rows.length / 25), from: 1, to: 25, total: rows.length })
        const second = resultWindow(rows, { ...DEFAULT_RESULT_QUERY, sport, page: 2 })
        expect(second.rows[0]?.id).toBe(rows[25]?.id)
        expect(second.rows.every((item, index) => index === 0 || (second.rows[index - 1]?.startsAt ?? '') >= item.startsAt)).toBe(true)
        expect(first.rows.some((item) => item.startsAt === locked[0]?.startsAt)).toBe(false)
      } else {
        expect(first.rows).toHaveLength(rows.length)
        expect(first.rows.at(-1)?.startsAt).toBe(locked[0]?.startsAt)
      }
    }
  })

  it('keeps newest-first order after a cricket or chess filter', () => {
    const cricket = forecastResultRows('cricket')
    const december = resultWindow(cricket, { ...DEFAULT_RESULT_QUERY, sport: 'cricket', from: '2026-12-01' })
    expect(december.total).toBeGreaterThan(0)
    expect(december.rows.map((item) => item.id)).toEqual(newestFirstIds(cricket.filter((item) => item.day >= '2026-12-01')).slice(0, december.rows.length))
    expect(december.rows.every((item) => item.day >= '2026-12-01')).toBe(true)

    const chess = forecastResultRows('chess')
    const named = resultWindow(chess, { ...DEFAULT_RESULT_QUERY, sport: 'chess', team: 'gukesh' })
    expect(named.total).toBeGreaterThan(0)
    expect(named.rows.map((item) => item.id)).toEqual(newestFirstIds(chess.filter((item) => `${item.fixture}\n${item.teams.join('\n')}`.toLowerCase().includes('gukesh'))))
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

const BANNED_CONFIDENCE = /worse than a coin flip|better than a coin flip|hit rate/i

describe('forecast result summary', () => {
  it('leaves draws out of the hit rate, the log loss and the Brier score', () => {
    const rows = [
      row({ id: 'hit', format: 'test', correct: true, logLoss: 0.5, brier: 0.4, day: '2026-11-01' }),
      row({ id: 'draw', format: 'test', drawn: true, day: '2026-11-02' }),
    ]
    const test = summariseResults(rows).find((item) => item.id === 'test')
    expect(test).toMatchObject({ scored: 1, hits: 1, hitRate: 1, drawsUnscored: 1, logLoss: 0.5, brier: 0.4 })
    expect(test?.logLoss).not.toBeCloseTo((0.5 + 0) / 2)
    expect(test?.brier).not.toBeCloseTo((0.4 + 0) / 2)
    expect(winnerComparisonText(test!)).toBe('Picked the winner 1 of 1 times (100.0%), more often than a 50/50 guess')
  })

  it('flags a small sample and uses an em dash when nothing is scored', () => {
    const scored = Array.from({ length: 12 }, (_, index) =>
      row({ id: `odi-${index}`, format: 'odi', correct: index < 8, logLoss: 0.5, brier: 0.4 }),
    )
    const summary = summariseResults(scored)
    const odi = summary.find((item) => item.id === 'odi')
    const test = summary.find((item) => item.id === 'test')
    expect(odi).toMatchObject({ scored: 12, hits: 8, smallSample: true })
    expect(summaryNotes(odi!)).toContain('n=12, small sample')
    expect(test).toMatchObject({
      scored: 0,
      hits: 0,
      hitRate: null,
      logLoss: null,
      brier: null,
      smallSample: false,
      confidenceJudgement: null,
      meanFavouriteProbability: null,
    })
    expect(hitRateText(test!)).toBe('—')
    expect(winnerComparisonText(test!)).toBe('—')
    expect(confidenceText(test!)).toBe('—')
    expect(technicalScoreText(test!)).toBe('—')
    expect(hitRateText(test!)).not.toContain('0%')
  })

  it('compares the hit rate with a 50/50 guess and describes confidence separately', () => {
    const over = Array.from({ length: 10 }, (_, index) =>
      row({
        id: `over-${index}`,
        format: 'odi',
        correct: index < 8,
        logLoss: 0.8,
        brier: 0.55,
        probabilities: [
          { id: 'A', probability: 0.9 },
          { id: 'B', probability: 0.1 },
        ],
      }),
    )
    const odi = summariseResults(over).find((item) => item.id === 'odi')!
    expect(odi.hitRate).toBeCloseTo(0.8, 12)
    expect(odi.meanFavouriteProbability).toBeCloseTo(0.9, 12)
    expect(odi.confidenceGapPoints).toBe(confidenceGapPoints(0.9, 0.8))
    expect(odi.confidenceGapPoints).toBe(10)
    expect(odi.confidenceJudgement).toBe('too-high')
    expect(winnerComparisonText(odi)).toBe('Picked the winner 8 of 10 times (80.0%), more often than a 50/50 guess')
    expect(confidenceText(odi)).toBe('Confidence: said 90.0% on average, the favourite won 80.0% — too confident by 10 points')
    expect(technicalScoreText(odi)).toBe(
      `Log loss 0.800. A 50/50 forecast scores ${COIN_FLIP_TWO_WAY_LOG_LOSS.toFixed(3)}. Brier 0.550. A 50/50 forecast scores 0.500. Confidence too high.`,
    )
    expect(confidenceText(odi)).not.toMatch(BANNED_CONFIDENCE)
    expect(technicalScoreText(odi)).not.toMatch(BANNED_CONFIDENCE)

    const under = summariseResults([
      row({
        id: 'under',
        format: 't20',
        correct: true,
        logLoss: 0.6,
        brier: 0.32,
        probabilities: [
          { id: 'A', probability: 0.55 },
          { id: 'B', probability: 0.45 },
        ],
      }),
    ]).find((item) => item.id === 't20')!
    expect(under.confidenceJudgement).toBe('too-low')
    expect(winnerComparisonText(under)).toBe('Picked the winner 1 of 1 times (100.0%), more often than a 50/50 guess')
    expect(confidenceText(under)).toBe('Confidence: said 55.0% on average, the favourite won 100.0% — not confident enough by 45 points')

    const level = summariseResults(
      Array.from({ length: 10 }, (_, index) =>
        row({
          id: `level-${index}`,
          format: 'test',
          correct: index < 6,
          logLoss: COIN_FLIP_TWO_WAY_LOG_LOSS,
          brier: 0.48,
          probabilities: [
            { id: 'A', probability: 0.6 },
            { id: 'B', probability: 0.4 },
          ],
        }),
      ),
    ).find((item) => item.id === 'test')!
    expect(level.confidenceJudgement).toBe('about-right')
    expect(confidenceText(level)).toBe('Confidence: said 60.0% on average, the favourite won 60.0% — confidence about right')
    expect(technicalScoreText(level)).toContain('Confidence about right.')
    expect(winnerComparisonText(level)).toBe('Picked the winner 6 of 10 times (60.0%), more often than a 50/50 guess')

    const coin = summariseResults([
      row({ id: 'coin', format: 'odi', correct: false, logLoss: 0.7, brier: 0.5, probabilities: [
        { id: 'A', probability: 0.5 },
        { id: 'B', probability: 0.5 },
      ] }),
    ]).find((item) => item.id === 'odi')!
    expect(winnerComparisonText(coin)).toBe('Picked the winner 0 of 1 times (0.0%), less often than a 50/50 guess')

    const full = summariseResults(Array.from({ length: 30 }, (_, index) => row({ id: `n${index}`, correct: true, logLoss: 0.4, brier: 0.2 })))
    expect(full.find((item) => item.id === 'odi')?.smallSample).toBe(false)
  })

  it('builds calibration bins from the favourite probability and leaves empty bins out of the occupied list', () => {
    const rows = [
      row({ id: 'high', correct: true, logLoss: 0.2, brier: 0.08, probabilities: [{ id: 'A', probability: 0.82 }, { id: 'B', probability: 0.18 }] }),
      row({ id: 'high-miss', correct: false, logLoss: 1.6, brier: 1.3, probabilities: [{ id: 'A', probability: 0.8 }, { id: 'B', probability: 0.2 }] }),
      row({ id: 'mid', correct: true, logLoss: 0.6, brier: 0.4, probabilities: [{ id: 'A', probability: 0.55 }, { id: 'B', probability: 0.45 }] }),
    ]
    const odi = summariseResults(rows).find((item) => item.id === 'odi')!
    const occupied = occupiedCalibrationBins(odi)
    expect(occupied.reduce((sum, bin) => sum + bin.count, 0)).toBe(odi.scored)
    expect(odi.calibration.reduce((sum, bin) => sum + bin.count, 0)).toBe(odi.scored)
    expect(occupied.map((bin) => calibrationBinLabel(bin))).toEqual(['50% to 60%', '80% to 90%'])
    const high = occupied.find((bin) => bin.lower === 0.8)!
    expect(high.count).toBe(2)
    expect(high.meanPredicted).toBeCloseTo(0.81, 12)
    expect(high.observed).toBeCloseTo(0.5, 12)
    expect(occupied.every((bin) => bin.count > 0)).toBe(true)
  })

  it('keeps cricket formats on a cricket summary and one overall row on a chess summary', () => {
    const cricket = summariseResults(sample, 'cricket')
    const chess = summariseResults(sample, 'chess')
    expect(cricket.map((row) => row.id)).toEqual(['odi', 't20', 'test', 'all'])
    expect(cricket.find((row) => row.id === 'all')?.scored).toBe(2)
    expect(chess).toHaveLength(1)
    expect(chess[0]).toMatchObject({ id: 'all', label: 'All games', scored: 1, hits: 1 })
    expect(chess[0]?.logLossBaseline).toBeCloseTo(Math.log(3), 12)
    expect(chess[0]?.brierBaseline).toBeCloseTo(2 / 3, 12)
    expect(winnerComparisonText(chess[0]!, 'chess')).toContain('three-way coin has no single favourite')
  })

  it('counts every locked row, not a filtered subset', () => {
    const all = summariseResults(sample).find((item) => item.id === 'all')
    const filtered = summariseResults(filterResultRows(sample, { ...DEFAULT_RESULT_QUERY, team: 'india' }))
    expect(all).toMatchObject({ scored: 3, hits: 2, drawsUnscored: 1 })
    expect(filtered.find((item) => item.id === 'all')?.scored).toBe(1)
    expect(all?.label).toBe('All results')
  })

  it('describes scored months and sports from the rows', () => {
    const text = startMonthScoreText([
      { startsAt: '2026-12-01T00:00:00.000Z', scored: true },
      { startsAt: '2026-12-02T00:00:00.000Z', scored: false },
      { startsAt: '2026-10-27T00:00:00.000Z', scored: true },
    ])
    expect(startMonthScores([
      { startsAt: '2026-12-16T00:00:00.000Z', scored: true },
      { startsAt: '2026-12-20T00:00:00.000Z', scored: false },
    ])).toEqual([{ month: '2026-12', label: 'December 2026', locked: 2, scored: 1 }])
    expect(text).toBe('By the month a match starts: October 2026, 1 of 1 scored. December 2026, 1 of 2 scored.')
    expect(text).not.toMatch(/have not been scored yet/i)
    expect(unscoredScoreText(76, 41, 4)).toBe('35 locked forecasts have no score. 4 of them are drawn Tests, which this model does not score.')
    expect(unscoredScoreText(4, 4, 0)).toBe('Every locked forecast has been scored.')
    expect(sportCountText([{ sport: 'cricket' }, { sport: 'cricket' }, { sport: 'chess' }])).toBe('2 cricket and 1 chess')
    expect(checkedOnText(['2026-11-30', '2026-10-25', '2026-10-25'])).toBe('25 Oct and 30 Nov 2026')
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
    expect(all.brier).toBeCloseTo(scored.reduce((sum, item) => sum + (item.brier ?? 0), 0) / scored.length, 12)
    expect(cricketScored.reduce((sum, item) => sum + (item.brier ?? 0), 0) / cricketScored.length).toBeCloseTo(
      FORECASTS.trackRecord.cricket?.brier ?? 0,
      5,
    )
    const favouriteProbabilities = scored.map((item) => Math.max(...item.probabilities.map((outcome) => outcome.probability)))
    expect(all.meanFavouriteProbability).toBeCloseTo(
      favouriteProbabilities.reduce((sum, value) => sum + value, 0) / favouriteProbabilities.length,
      12,
    )
    expect(all.smallSample).toBe(all.scored > 0 && all.scored < SMALL_SAMPLE_BELOW)
    expect(all.calibration.reduce((sum, bin) => sum + bin.count, 0)).toBe(all.scored)
    expect(occupiedCalibrationBins(all).every((bin) => bin.count > 0)).toBe(true)
    for (const item of summary) {
      expect(confidenceText(item)).not.toMatch(/worse than a coin flip|better than a coin flip/i)
      expect(technicalScoreText(item)).not.toMatch(/worse than a coin flip|better than a coin flip/i)
      expect(confidenceText(item).toLowerCase()).not.toContain('hit rate')
      if (item.hitRate != null && item.hitRate > 0.5 && item.confidenceJudgement === 'too-high') {
        expect(winnerComparisonText(item)).toContain('more often than a 50/50 guess')
        expect(confidenceText(item)).toContain('too confident')
      }
    }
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

  it('does not treat a tie or a no-result as a Test draw', () => {
    const records: DrawRecord[] = [
      { eventDate: '2026-11-05', cricketFormat: 'odi', personId: 'Bangladesh', opponentId: 'West Indies', outcome: 'draw' },
      { eventDate: '2026-11-05', cricketFormat: 'test', personId: 'Bangladesh', opponentId: 'West Indies', outcome: null },
    ]
    expect(unscoredDrawIds(locked, records).size).toBe(0)
  })
})
