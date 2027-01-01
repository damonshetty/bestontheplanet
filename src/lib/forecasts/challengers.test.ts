import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { ForecastChallengers } from '@/components/forecast-challengers'
import { CHALLENGERS } from '@/lib/forecasts/challengers'
import { FORECASTS } from '@/lib/forecasts/public'
import { metadata } from '@/app/(frontend)/predictions/page'

type BacktestFile = {
  records: Array<{ eventDate: string; scoreable?: boolean; outcome?: string | null; cricketFormat?: string | null }>
}

function heldOutRows(file: BacktestFile, from: string, cricket: boolean) {
  return file.records.filter((row) => {
    if (row.eventDate < from) return false
    if (row.scoreable === false) return false
    if (cricket && row.outcome === 'draw') return false
    return row.outcome === 'win' || row.outcome === 'loss' || row.outcome === 'draw'
  })
}

function logLossText(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(4) : ''
}

const BETTING = /\b(odds|bookmakers?|bookies|tips?|tipsters?|wagers?|stakes?|payouts?|bet now|free bets?)\b/i

describe('committed challenger snapshot', () => {
  const cricket = CHALLENGERS.studies.find((study) => study.sport === 'cricket')
  const chess = CHALLENGERS.studies.find((study) => study.sport === 'chess')
  const logistic = cricket?.models.find((model) => model.id === 'logistic-rating-gap')
  const chessLogistic = chess?.models.find((model) => model.id === 'logistic-multinomial')

  it('scores the published held-out windows and reports the 0.01 bar without promoting', () => {
    const cricketFile = JSON.parse(readFileSync('data/backtests/cricket.json', 'utf8')) as BacktestFile
    const chessFile = JSON.parse(readFileSync('data/backtests/chess.json', 'utf8')) as BacktestFile
    const cricketHeldOut = heldOutRows(cricketFile, '2026-01-04', true).filter((row) => row.eventDate <= '2026-12-21')
    const chessHeldOut = heldOutRows(chessFile, '2025-11-01', false).filter((row) => row.eventDate <= '2026-12-29')
    expect(CHALLENGERS.promotion).toBe('manual-only')
    expect(cricket).toMatchObject({
      trainFrom: '2002-06-27',
      trainTo: '2025-12-29',
      trainN: 6127,
      cutoff: '2025-12-31',
      testFrom: '2026-01-04',
      testTo: '2026-12-21',
      testN: 753,
      homeUsed: true,
      championVersion: '0.3.0-draft',
    })
    expect(cricketHeldOut).toHaveLength(753)
    expect(chess).toMatchObject({
      trainN: 1643,
      cutoff: '2025-10-27',
      testFrom: '2025-11-01',
      testTo: '2026-12-29',
      testN: 753,
      homeUsed: false,
      championVersion: '0.4.0-draft',
    })
    expect(cricket?.testN).toBeGreaterThan(0)
    expect(chess?.testN).toBeGreaterThan(0)
    expect(logistic?.beatsChampionBy001).toBe(false)
    expect(logistic?.logLossGainVsChampion ?? 0).toBeLessThan(0.01)
    expect(chessLogistic?.beatsChampionBy001).toBe(false)
    const cricketElo = cricket?.models.find((model) => model.id === 'cricket-0.2.0-draft')
    expect(cricket?.models.find((model) => model.role === 'champion')?.overall.logLoss).toBeCloseTo(0.5688842601660552, 12)
    expect(cricketElo?.overall.logLoss).toBeCloseTo(0.657910513894483, 12)
    expect(CHALLENGERS.promotion).toBe('manual-only')
    expect(cricket?.models.map((model) => model.id)).toEqual([
      'cricket-0.3.0-draft',
      'logistic-rating-gap',
      'cricket-0.2.0-draft',
      'gbdt-softmax',
      'ordered-logit',
      'mlp-hidden',
      'random-forest',
      'coin-flip',
    ])
    expect(cricket?.models.map((model) => model.overall.n)).toEqual(Array.from({ length: 8 }, () => cricket?.testN))
    expect(cricket?.outcomes).toContain('Draws are not scored')
    expect(chess?.models.find((model) => model.role === 'champion')?.overall.logLoss).toBeCloseTo(0.9155993407296539, 12)
    expect(chess?.models.find((model) => model.id === 'chess-0.3.0-draft')?.overall.logLoss).toBeCloseTo(0.9301932843519752, 12)
    expect(chess?.models.map((model) => model.id)).toEqual([
      'chess-0.4.0-draft',
      'logistic-multinomial',
      'chess-0.3.0-draft',
      'gbdt-softmax',
      'ordered-logit',
      'mlp-hidden',
      'random-forest',
      'coin-flip',
      'draw-rate',
    ])
    expect(chess?.models.map((model) => model.overall.n)).toEqual(Array.from({ length: 9 }, () => chess?.testN))
    const formats = ['test', 'odi', 't20']
    for (const format of formats) {
      const counts = cricket?.models.map((model) => model.byFormat.find((slice) => slice.format === format)?.metrics.n)
      expect(new Set(counts).size).toBe(1)
    }
  })

  it('copies locked champion probabilities and keeps challenger probabilities in range', () => {
    const locked = new Map(FORECASTS.locked.map((row) => [row.id, row]))
    expect(CHALLENGERS.matches).toHaveLength(FORECASTS.locked.length)
    for (const match of CHALLENGERS.matches) {
      const source = locked.get(match.id)
      expect(source?.probabilities.map((outcome) => [outcome.id, outcome.probability])).toEqual(
        match.sides.map((side) => [side.id, side.champion]),
      )
      const sum = match.sides.reduce((total, side) => total + side.logistic, 0)
      expect(sum).toBeCloseTo(1, 6)
      expect(match.sides.every((side) => side.logistic > 0 && side.logistic < 1)).toBe(true)
    }
  })

  it('renders probabilities only, and the forecasts page stays noindex', () => {
    const html = renderToStaticMarkup(createElement(ForecastChallengers, { report: CHALLENGERS }))
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    const cricketChampion = cricket?.models.find((model) => model.role === 'champion')
    const cricketLogistic = cricket?.models.find((model) => model.id === 'logistic-rating-gap')
    const cricketGlicko = cricket?.models.find((model) => model.role === 'champion')
    const chessChampion = chess?.models.find((model) => model.role === 'champion')
    const chessLogisticModel = chess?.models.find((model) => model.id === 'logistic-multinomial')
    const chessGlicko = chess?.models.find((model) => model.role === 'champion')
    const chessCoin = chess?.models.find((model) => model.id === 'coin-flip')
    const chessDraw = chess?.models.find((model) => model.id === 'draw-rate')
    expect(text).toContain(logLossText(cricketChampion?.overall.logLoss))
    expect(text).toContain(logLossText(cricketLogistic?.overall.logLoss))
    expect(text).toContain(logLossText(cricketGlicko?.overall.logLoss))
    expect(text).toContain('Draws are not scored')
    expect(text).toContain(logLossText(chessChampion?.overall.logLoss))
    expect(text).toContain(logLossText(chessLogisticModel?.overall.logLoss))
    expect(text).toContain(logLossText(chessGlicko?.overall.logLoss))
    expect(text).toContain(logLossText(chessCoin?.overall.logLoss))
    expect(text).toContain(logLossText(chessDraw?.overall.logLoss))
    expect(text).toContain('Gradient-boosted trees')
    expect(text).toContain('Champion 0.3.0-draft')
    expect(text).toContain('Ordered logit')
    expect(text).toContain('Small neural net')
    expect(text).toContain('Random forest')
    expect(text).toContain('Current champion')
    expect(text).toContain('Skill vs baseline')
    expect(text).toContain('Test')
    expect(text).toContain('ODI')
    expect(text).toContain('T20I')
    expect(text).toContain('Classical')
    expect(text).toContain('does not lower held-out log loss by 0.01')
    expect(text).toContain('Promotion is manual only')
    expect(text).not.toMatch(BETTING)
    expect(metadata.robots).toMatchObject({ index: false, follow: false })
    const hub = readFileSync('src/app/(frontend)/predictions/page.tsx', 'utf8')
    const sportPage = readFileSync('src/components/forecast-sport-page.tsx', 'utf8')
    expect(hub).toContain('ForecastDisclaimer')
    expect(hub).toContain('indexable: false')
    expect(sportPage).toContain('ForecastDisclaimer')
    expect(sportPage).toContain('ForecastChallengers')
    expect(readFileSync('src/app/(frontend)/predictions/cricket/page.tsx', 'utf8')).toContain('indexable: false')
    expect(readFileSync('src/app/(frontend)/predictions/chess/page.tsx', 'utf8')).toContain('indexable: false')
    const writer = readFileSync('src/scripts/challengers.ts', 'utf8')
    expect(writer).toContain('altersLockedForecasts: false')
    expect(writer).not.toContain('writeTrack')
    expect(readFileSync('data/live/track.json', 'utf8')).not.toContain('logistic-rating-gap')
  })
})
