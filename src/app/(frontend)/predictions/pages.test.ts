import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'

import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('notFound')
  },
  useSearchParams: () => new URLSearchParams(),
}))

import ChessPredictionsPage, { metadata as chessMetadata } from '@/app/(frontend)/predictions/chess/page'
import CricketPredictionsPage, { metadata as cricketMetadata } from '@/app/(frontend)/predictions/cricket/page'
import PredictionsPage, { metadata as hubMetadata } from '@/app/(frontend)/predictions/page'
import { ForecastChallengers } from '@/components/forecast-challengers'
import { ForecastDisclaimer, ForecastLinks } from '@/components/forecast-disclaimer'
import { ForecastSportPage } from '@/components/forecast-sport-page'
import { ForecastSummary } from '@/components/forecast-summary'
import { BRIER_SCORE_DEFINITION, LOG_LOSS_DEFINITION } from '@/components/score-metric-heading'
import { CHALLENGERS } from '@/lib/forecasts/challengers'
import { forecastResultRows, lockedForecasts } from '@/lib/forecasts/locked-rows'
import { BEGAMBLEAWARE_URL, FORECAST_DISCLAIMER, FORECAST_PAGE_PATHS } from '@/lib/forecasts/public'
import { CORE_INDEXABLE_PATHS } from '@/lib/indexing'
import { pathIsAllowlisted, pathIsIndexable } from '@/lib/indexing-policy'
import { siteRobots } from '@/lib/seo'

const BETTING = /\b(odds|bookmakers?|bookies|tips?|tipsters?|wagers?|stakes?|payouts?|bet now|free bets?)\b/i

function forecastResultFixtures(html: string): string[] {
  const table = html.split('id="forecast-results"')[1] ?? ''
  const body = table.split('<tbody>')[1]?.split('</tbody>')[0] ?? ''
  return [...body.matchAll(/<th scope="row">([^<]+)/g)].map((match) => match[1] ?? '')
}

function visible(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

function withForecasts<T>(run: () => T): T {
  const previous = process.env.BOTP_PUBLIC_FORECASTS
  process.env.BOTP_PUBLIC_FORECASTS = 'on'
  try {
    return run()
  } finally {
    if (previous == null) delete process.env.BOTP_PUBLIC_FORECASTS
    else process.env.BOTP_PUBLIC_FORECASTS = previous
  }
}

afterEach(() => {
  delete process.env.BOTP_PUBLIC_FORECASTS
})

describe('forecast hub and sport pages', () => {
  it('keeps the three forecast URLs noindex and off the editorial allowlist', () => {
    expect([...CORE_INDEXABLE_PATHS]).toEqual([
      '/',
      '/methodology',
      '/methodology/forecasting',
      '/methodology/backtests',
      '/about',
      '/privacy',
      '/terms',
    ])
    for (const path of ['/predictions', '/predictions/cricket', '/predictions/chess'] as const) {
      expect(pathIsAllowlisted(path, {})).toBe(false)
      expect(pathIsIndexable(path, {})).toBe(false)
      expect(siteRobots(false, {}, path)).toEqual({ index: false, follow: false })
      expect(FORECAST_PAGE_PATHS).toContain(path)
    }
    expect(hubMetadata.robots).toMatchObject({ index: false, follow: false })
    expect(cricketMetadata.robots).toMatchObject({ index: false, follow: false })
    expect(chessMetadata.robots).toMatchObject({ index: false, follow: false })
  })

  it('renders the hub with sport links, headline figures and the disclaimer', () => {
    const html = withForecasts(() => renderToStaticMarkup(createElement(PredictionsPage)))
    const text = visible(html)
    expect(html).toContain('href="/predictions/cricket"')
    expect(html).toContain('href="/predictions/chess"')
    expect(text).toContain('Forecasts and track record')
    expect(text).toContain('Choose a sport')
    expect(text).toContain('Cricket forecasts')
    expect(text).toContain('Chess forecasts')
    expect(text).toContain(`${lockedForecasts('cricket').length} locked`)
    expect(text).toContain(`${lockedForecasts('chess').length} locked`)
    expect(text).toContain(FORECAST_DISCLAIMER)
    expect(html).toContain(`href="${BEGAMBLEAWARE_URL}"`)
    expect(html).not.toContain('id="forecast-results"')
    expect(html).not.toContain('id="forecast-sport"')
    expect(text).not.toMatch(BETTING)
  })

  it('renders cricket forecasts without chess locked rows', () => {
    const html = withForecasts(() => renderToStaticMarkup(createElement(CricketPredictionsPage)))
    const text = visible(html)
    const cricket = lockedForecasts('cricket')
    const chess = lockedForecasts('chess')
    expect(text).toContain('Cricket forecasts and track record')
    expect(html).toContain('href="/predictions"')
    expect(html).toContain('href="/predictions/chess"')
    expect(text).toContain(FORECAST_DISCLAIMER)
    expect(html).toContain(`href="${BEGAMBLEAWARE_URL}"`)
    expect(text).toContain('Teaching comparison')
    expect(text).not.toContain('Chess, date-corrected held-out')
    expect(text).toContain(BRIER_SCORE_DEFINITION)
    expect(text).toContain(LOG_LOSS_DEFINITION)
    expect(text).not.toContain('How the chess ratings work')
    expect(text).toContain(cricket[0]?.fixture ?? '')
    const cricketRows = forecastResultRows('cricket')
    const cricketPage = forecastResultFixtures(html)
    expect(html.indexOf('id="forecast-results"')).toBeGreaterThan(-1)
    expect(cricketPage[0]).toBe(cricketRows[0]?.fixture)
    expect(cricketPage).toEqual(cricketRows.slice(0, 25).map((row) => row.fixture))
    expect(cricketPage).not.toContain(cricket[0]?.fixture)
    expect(text).toContain('1–25 of')
    for (const row of chess) expect(text).not.toContain(row.fixture)
    expect(text).not.toMatch(BETTING)
  })

  it('renders chess forecasts without cricket locked rows', () => {
    const html = withForecasts(() => renderToStaticMarkup(createElement(ChessPredictionsPage)))
    const text = visible(html)
    const cricket = lockedForecasts('cricket')
    const chess = lockedForecasts('chess')
    expect(text).toContain('Chess forecasts and track record')
    expect(html).toContain('href="/predictions"')
    expect(html).toContain('href="/predictions/cricket"')
    expect(text).toContain(FORECAST_DISCLAIMER)
    expect(html).toContain(`href="${BEGAMBLEAWARE_URL}"`)
    expect(text).toContain('Chess, date-corrected held-out')
    expect(text).not.toContain('Teaching comparison')
    expect(text).toContain(BRIER_SCORE_DEFINITION)
    expect(text).toContain(LOG_LOSS_DEFINITION)
    expect(text).toContain('How the chess ratings work')
    expect(text).toContain('classical Lichess game history')
    expect(text).toContain('FIDE Elo is kept only as a separate benchmark')
    expect(text).toContain('6-month half-life, K=24')
    expect(text).toContain('Davidson draw curve')
    expect(text).toContain('White first-move adjustment')
    expect(html.indexOf('id="forecast-results"')).toBeGreaterThan(-1)
    expect(html.indexOf('How the chess ratings work')).toBeGreaterThan(html.indexOf('id="forecast-results"'))
    expect(text).toContain(chess[0]?.fixture ?? '')
    const chessRows = forecastResultRows('chess')
    const chessPage = forecastResultFixtures(html)
    expect(chessPage[0]).toBe(chessRows[0]?.fixture)
    expect(chessPage).toEqual(chessRows.map((row) => row.fixture))
    expect(chessPage.at(-1)).toBe(chess[0]?.fixture)
    for (const row of cricket) expect(text).not.toContain(row.fixture)
    expect(text).not.toMatch(BETTING)
  })

  it('keeps disclaimer, navigation and guardrail copy on the shared forecast chrome', () => {
    const disclaimer = renderToStaticMarkup(createElement(ForecastDisclaimer))
    const links = renderToStaticMarkup(createElement(ForecastLinks, { current: '/predictions' }))
    expect(visible(disclaimer)).toContain(FORECAST_DISCLAIMER)
    expect(disclaimer).toContain(`href="${BEGAMBLEAWARE_URL}"`)
    expect(links).toContain('href="/predictions/cricket"')
    expect(links).toContain('href="/predictions/chess"')
    expect(links).toContain('href="/predictions/model-card"')
    expect(readFileSync('src/app/(frontend)/predictions/page.tsx', 'utf8')).toContain('ForecastDisclaimer')
    expect(readFileSync('src/components/forecast-sport-page.tsx', 'utf8')).toContain('ForecastDisclaimer')
    expect(readFileSync('src/app/(frontend)/predictions/page.tsx', 'utf8')).toContain('indexable: false')
    expect(readFileSync('src/app/(frontend)/predictions/cricket/page.tsx', 'utf8')).toContain('indexable: false')
    expect(readFileSync('src/app/(frontend)/predictions/chess/page.tsx', 'utf8')).toContain('indexable: false')
    expect(readFileSync('src/app/(frontend)/predictions/cricket/page.tsx', 'utf8')).toContain('ForecastSportPage')
    expect(readFileSync('src/app/(frontend)/predictions/chess/page.tsx', 'utf8')).toContain('ForecastSportPage')
  })
})

describe('sport-specific forecast sections', () => {
  it('keeps cricket summary and challengers on cricket rows only', () => {
    const rows = forecastResultRows('cricket')
    const summary = visible(renderToStaticMarkup(createElement(ForecastSummary, { rows, sport: 'cricket' })))
    const challengers = visible(
      renderToStaticMarkup(createElement(ForecastChallengers, { report: CHALLENGERS, sport: 'cricket' })),
    )
    expect(summary).toContain('Winners picked, by format and overall')
    expect(summary).toContain('Teaching comparison')
    expect(summary).toContain(BRIER_SCORE_DEFINITION)
    expect(summary).toContain(LOG_LOSS_DEFINITION)
    expect(summary).not.toContain('Chess 0.3.0-draft, time-based held-out')
    expect(challengers).toContain('Locked cricket forecasts')
    expect(challengers).toContain('Test')
    expect(challengers).toContain('Gradient-boosted trees')
    expect(challengers).toContain('Glicko-2')
    expect(challengers).toContain('Ordered logit')
    expect(challengers).toContain('Small neural net')
    expect(challengers).toContain('Random forest')
    expect(challengers).toContain('Current champion')
    expect(challengers).toContain('Draws are not scored')
    expect(challengers).not.toContain('Locked chess forecasts')
    expect(rows.every((row) => row.sport === 'cricket')).toBe(true)
  })

  it('keeps chess summary and challengers on chess rows only', () => {
    const rows = forecastResultRows('chess')
    const summary = visible(renderToStaticMarkup(createElement(ForecastSummary, { rows, sport: 'chess' })))
    const challengers = visible(
      renderToStaticMarkup(createElement(ForecastChallengers, { report: CHALLENGERS, sport: 'chess' })),
    )
    expect(summary).toContain('Winners picked, all locked chess games')
    expect(summary).toContain('Chess, date-corrected held-out')
    expect(summary).toContain(BRIER_SCORE_DEFINITION)
    expect(summary).toContain(LOG_LOSS_DEFINITION)
    expect(summary).not.toContain('Teaching comparison')
    expect(summary).toContain('three-way coin')
    expect(challengers).toContain('Locked chess forecasts')
    expect(challengers).toContain('Classical')
    expect(challengers).toContain('Gradient-boosted trees')
    expect(challengers).toContain('Random forest')
    expect(challengers).toContain('Current champion')
    expect(challengers).not.toContain('Locked cricket forecasts')
    expect(rows.every((row) => row.sport === 'chess')).toBe(true)
  })

  it('renders the sport page body used by both dedicated routes', () => {
    const cricket = visible(renderToStaticMarkup(createElement(ForecastSportPage, { sport: 'cricket' })))
    const chess = visible(renderToStaticMarkup(createElement(ForecastSportPage, { sport: 'chess' })))
    expect(cricket).toContain('This page is cricket only')
    expect(chess).toContain('This page is chess only')
    expect(chess).toContain('How the chess ratings work')
    expect(cricket).not.toContain('How the chess ratings work')
    expect(cricket).toContain(FORECAST_DISCLAIMER)
    expect(chess).toContain(FORECAST_DISCLAIMER)
  })
})
