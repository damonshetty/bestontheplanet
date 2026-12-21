import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { describe, expect, it } from 'vitest'

import { ForecastSummary } from '@/components/forecast-summary'
import { BRIER_SCORE_DEFINITION, LOG_LOSS_DEFINITION } from '@/components/score-metric-heading'
import { FORECASTS } from '@/lib/forecasts/public'
import {
  accuracyPercent,
  CHESS_HELD_OUT,
  CHESS_SPLIT,
  PROMOTED_VERSION_RECORD,
  EXPERIMENT_BY_FORMAT,
  EXPERIMENT_SCORES,
  EXPERIMENT_SPLIT,
  TEACHING_ENGINE_NOTE,
  TEACHING_SCORES,
  TEACHING_SPLIT,
} from '@/lib/forecasts/historical-backtests'
import { hitRateText, summariseResults, toResultRows, unscoredDrawIds, type LockedForecast } from '@/lib/forecasts/results-table'
import { loadTestDrawRecords } from '@/lib/forecasts/unscored-draws'

const BETTING_WORDS = /\b(odds|bookmakers?|bookies|tips?|tipsters?|value bets?|stakes?|wagers?|payouts?|accumulators?|bet now|free bets?)\b/i
const UNSCORED_METHODS = /\b(ridge|lasso|random forest|gradient boosting)\b/i

function visible(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function tables(html: string): { caption: string; text: string }[] {
  return html
    .split('<table')
    .slice(1)
    .map((part) => {
      const chunk = part.split('</table>')[0] ?? ''
      const caption = chunk.match(/<caption>([\s\S]*?)<\/caption>/)?.[1] ?? ''
      return { caption: visible(caption), text: visible(chunk) }
    })
}

describe('historical backtest figures', () => {
  it('keeps the teaching scores and the one-event coin-flip Brier', () => {
    expect(TEACHING_SPLIT).toMatchObject({
      trainFrom: '27 June 2002',
      trainTo: '29 December 2025',
      trainN: '6,127',
      cutoff: '31 December 2025',
      testFrom: '4 January 2026',
      testTo: '24 November 2026',
      testN: '679',
    })
    expect(TEACHING_SCORES.map((row) => [row.model, row.logLoss, row.brier, row.picked])).toEqual([
      ['Elo rating-only', '0.6217', '0.2167', '430/679 (63.3%)'],
      ['Logistic (rating gap + home flag)', '0.6152', '0.2136', '443/679 (65.2%)'],
      ['Platt scaling of the Elo logit', '0.6222', '0.2168', '427/679 (62.9%)'],
      ['Coin flip', '0.6931', '0.2500', '—'],
    ])
  })

  it('keeps the 0.2.0-draft experiment scores and the missed 0.01 rule', () => {
    expect(EXPERIMENT_SPLIT).toMatchObject({
      testFrom: '26 January 2026',
      testTo: '14 October 2026',
      testN: '602',
      adoptedGain: '0.0049',
      adoptionBar: '0.01',
    })
    expect(EXPERIMENT_SCORES.map((row) => [row.model, row.accuracy, row.brier, row.logLoss, row.gain])).toEqual([
      ['0.2.0-draft', '0.5897', '0.4658', '0.6578', '—'],
      ['Home', '0.6030', '0.4637', '0.6556', '0.0022'],
      ['Calib', '0.5897', '0.4635', '0.6546', '0.0032'],
      ['Both (home plus temperature)', '0.6030', '0.4619', '0.6529', '0.0049'],
    ])
    expect(EXPERIMENT_BY_FORMAT.map((row) => [row.model, accuracyPercent(row.t20i.accuracy), accuracyPercent(row.odi.accuracy), accuracyPercent(row.test.accuracy)])).toEqual([
      ['0.2.0-draft', '60.1%', '54.3%', '47.1%'],
      ['Home', '61.3%', '55.6%', '52.9%'],
      ['Calib', '60.1%', '54.3%', '47.1%'],
      ['Both (home plus temperature)', '61.3%', '55.6%', '52.9%'],
    ])
    expect(accuracyPercent('0.6131')).toBe('61.3%')
    expect(accuracyPercent('0.6156')).toBe('61.6%')
    expect(accuracyPercent('0.2536')).toBe('25.4%')
    expect(CHESS_SPLIT).toMatchObject({
      trainOccupiedFrom: '12 October 2023',
      trainOccupiedTo: '1 October 2025',
      calendarTrainThrough: '27 October 2025',
      calendarHeldOutFrom: '31 October 2025',
      heldOutOccupiedFrom: '1 November 2025',
      heldOutOccupiedTo: '25 October 2026',
      heldOutN: '627',
    })
    expect(CHESS_HELD_OUT.map((row) => [row.model, row.accuracy, row.logLoss])).toEqual([
      ['Engine 0.3.0-draft', '0.6156', '0.9255'],
      ['Draw-rate baseline', '0.6156', '0.9311'],
      ['Three-way coin', null, '1.0986'],
      ['FIDE logistic', '0.2536', '1.2853'],
    ])
    expect(EXPERIMENT_BY_FORMAT.map((row) => [row.model, row.test, row.odi, row.t20i])).toEqual([
      [
        '0.2.0-draft',
        { accuracy: '0.4706', brier: '0.5029', logLoss: '0.6959' },
        { accuracy: '0.5432', brier: '0.4899', logLoss: '0.6832' },
        { accuracy: '0.6012', brier: '0.4607', logLoss: '0.6525' },
      ],
      [
        'Home',
        { accuracy: '0.5294', brier: '0.4851', logLoss: '0.6780' },
        { accuracy: '0.5556', brier: '0.4905', logLoss: '0.6850' },
        { accuracy: '0.6131', brier: '0.4587', logLoss: '0.6502' },
      ],
      [
        'Calib',
        { accuracy: '0.4706', brier: '0.5090', logLoss: '0.7020' },
        { accuracy: '0.5432', brier: '0.4897', logLoss: '0.6828' },
        { accuracy: '0.6012', brier: '0.4577', logLoss: '0.6485' },
      ],
      [
        'Both (home plus temperature)',
        { accuracy: '0.5294', brier: '0.4843', logLoss: '0.6771' },
        { accuracy: '0.5556', brier: '0.4888', logLoss: '0.6826' },
        { accuracy: '0.6131', brier: '0.4568', logLoss: '0.6473' },
      ],
    ])
  })
})

describe('forecast summary backtests', () => {
  const locked = FORECASTS.locked as unknown as LockedForecast[]
  const rows = toResultRows(locked, unscoredDrawIds(locked, loadTestDrawRecords()))
  const html = renderToStaticMarkup(createElement(ForecastSummary, { rows }))
  const text = visible(html)
  const rendered = tables(html)
  const live = rendered[0]
  const confidence = rendered.find((table) => table.caption.startsWith('Confidence by format and overall'))
  const allResults = summariseResults(rows).find((row) => row.id === 'all')
  const dates = rendered.find((table) => table.caption.includes('Training dates and held-out dates'))
  const teaching = rendered.find((table) => table.caption.startsWith('Teaching comparison'))
  const experiment = rendered.find((table) => table.caption.startsWith('Experiment on cricket'))
  const byFormat = rendered.find((table) => table.caption.startsWith('Same cricket experiment, by format'))
  const chess = rendered.find((table) => table.caption.startsWith('Chess 0.3.0-draft'))

  it('leaves the locked-forecast table first and unchanged in its caption', () => {
    expect(live?.caption).toBe('Winners picked, by format and overall. All locked forecasts, not the filtered rows.')
    expect(live?.text).toContain('Compared with a 50/50 guess')
    expect(live?.text).toContain(hitRateText(allResults!))
    expect(live?.text).not.toContain('0.6217')
    expect(live?.text).not.toContain('0.6578')
    expect(confidence?.caption).toContain('Log loss and Brier are the technical scores')
    expect(confidence?.text).toContain(BRIER_SCORE_DEFINITION)
    expect(confidence?.text).toContain(LOG_LOSS_DEFINITION)
    expect(confidence?.text).not.toContain('0.6217')
    const captionAt = html.indexOf('Winners picked, by format and overall. All locked forecasts, not the filtered rows.')
    const confidenceAt = html.indexOf('Confidence by format and overall.')
    const backtestAt = html.indexOf('id="historical-backtests"')
    expect(captionAt).toBeGreaterThan(-1)
    expect(confidenceAt).toBeGreaterThan(captionAt)
    expect(backtestAt).toBeGreaterThan(confidenceAt)
  })

  it('labels the new material as historical backtests and keeps the studies apart', () => {
    expect(text).toContain('Historical backtests')
    expect(text).toContain('Not the locked forecasts in the tables above')
    expect(teaching?.caption).toContain('n=679')
    expect(teaching?.caption).toContain('One-event Brier')
    expect(teaching?.text).toContain(BRIER_SCORE_DEFINITION)
    expect(teaching?.text).toContain(LOG_LOSS_DEFINITION)
    expect(teaching?.caption).toContain('not the live engine')
    expect(teaching?.text).toContain('0.6217')
    expect(teaching?.text).toContain('430/679 (63.3%)')
    expect(teaching?.text).not.toContain('0.6578')
    expect(experiment?.caption).toContain('n=602')
    expect(experiment?.caption).toContain('Two-way Brier')
    expect(experiment?.text).toContain(BRIER_SCORE_DEFINITION)
    expect(experiment?.text).toContain(LOG_LOSS_DEFINITION)
    expect(experiment?.caption).toContain('0.2.0-draft')
    expect(experiment?.text).toContain('0.6529')
    expect(experiment?.text).toContain('0.0049')
    expect(experiment?.text).not.toContain('0.6217')
    expect(byFormat?.caption).toContain('Test n=17')
    expect(byFormat?.caption).toContain('ODI n=81')
    expect(byFormat?.caption).toContain('T20I n=504')
    expect(byFormat?.caption).toContain('not a third sample')
    expect(byFormat?.text).toContain('0.6959')
    expect(byFormat?.text).toContain('61.3%')
    expect(byFormat?.text).toContain('60.1%')
    expect(byFormat?.text).toContain('47.1%')
    expect(byFormat?.text).not.toContain('0.6131')
    expect(byFormat?.text).not.toContain('0.6217')
    expect(teaching?.text).toContain('Not split by format')
    expect(text).toContain(TEACHING_ENGINE_NOTE)
    expect(text).toContain('59.2%')
    expect(text).toContain('0.6580')
    expect(text).toContain('60.1% and 0.6507')
    expect(teaching?.text).not.toContain('T20I')
    expect(teaching?.text).not.toContain('61.3%')
    expect(dates?.text).toContain('27 June 2002 to 29 December 2025')
    expect(dates?.text).toContain('6,127')
    expect(dates?.text).toContain('31 December 2025')
    expect(dates?.text).toContain('4 January 2026 to 24 November 2026')
    expect(dates?.text).toContain('1 October 2023 to 25 January 2026')
    expect(dates?.text).toContain('1,576')
    expect(dates?.text).toContain('26 January 2026 to 14 October 2026')
    expect(dates?.text).toContain('12 October 2023 to 1 October 2025')
    expect(dates?.text).toContain('27 October 2025')
    expect(dates?.text).toContain('1 November 2025 to 25 October 2026')
    expect(dates?.text).toContain('31 October 2025')
    expect(chess?.text).toContain('61.6%')
    expect(chess?.text).toContain('25.4%')
    expect(chess?.text).toContain('0.9255')
    expect(chess?.text).toContain('0.9311')
    expect(chess?.text).toContain('1.0986')
    expect(chess?.text).toContain('1.2853')
    expect(chess?.text).toContain('Three outcomes')
    expect(chess?.text).toContain(LOG_LOSS_DEFINITION)
    expect(chess?.caption).toContain('Not a cricket sample')
  })

  it('states the interview points and withholds unpublished comparisons', () => {
    expect(text).toContain('This is a time-based backtest. The model is fit on earlier matches only, then scored on later matches it did not see.')
    expect(text).toContain('not split by format')
    expect(text).toContain('three outcomes')
    expect(text).toContain('not the same kind of hit rate')
    expect(text).toContain('How the model learns')
    expect(text).toContain('refreshes Cricsheet results')
    expect(text).toContain('classical Lichess broadcasts from the last 14 days')
    expect(text).toContain('both players are at 2500 or above')
    expect(text).toContain('K of 16, 24 or 32')
    expect(text).toContain('half-life of 4, 6 or 9 months')
    expect(text).toContain('recent weight of 0.8, 1 or 1.25')
    expect(text).toContain('scored on the earlier training dates')
    expect(text).toContain('at least 0.01')
    expect(text).toContain('at least two held-out matches')
    expect(text).toContain('does not edit a forecast that is already locked')
    expect(text).toContain('not in that search')
    expect(text).toContain('TypeScript in this repository')
    expect(text).toContain('not a third-party AI model')
    expect(text).toContain('not fine-tuning a pre-trained model')
    expect(text).toContain('built from scratch from public results')
    expect(text).toContain('Python with scikit-learn LogisticRegression')
    expect(text).toContain(PROMOTED_VERSION_RECORD)
    expect(text).toContain('time-based split')
    expect(text).toContain('cricket 0.2.0-draft')
    expect(text).toContain('not logistic regression')
    expect(text).toContain('already close to calibrated')
    expect(text).toContain('under the 0.01 adoption rule')
    expect(text).toContain('was not adopted')
    expect(text).toContain('one-event score')
    expect(text).toContain('two-way score')
    expect(text).not.toMatch(BETTING_WORDS)
    expect(text).not.toMatch(UNSCORED_METHODS)
    expect(text.toLowerCase()).not.toMatch(/bookmaker|decimal price|value bet/)
  })
})
