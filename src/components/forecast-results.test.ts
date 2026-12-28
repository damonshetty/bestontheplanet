import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}))

import { ForecastResults } from '@/components/forecast-results'
import { forecastResultRows } from '@/lib/forecasts/locked-rows'
import { DEFAULT_PAGE_SIZE } from '@/lib/forecasts/results-table'

function visible(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

function forecastResultFixtures(html: string): string[] {
  const table = html.split('id="forecast-results"')[1] ?? ''
  const body = table.split('<tbody>')[1]?.split('</tbody>')[0] ?? ''
  return [...body.matchAll(/<th scope="row">([^<]+)/g)].map((match) => match[1] ?? '')
}

describe('forecast results table', () => {
  it('shows cricket page 1 as the newest locked matches', () => {
    const rows = forecastResultRows('cricket')
    const html = renderToStaticMarkup(createElement(ForecastResults, { rows, sport: 'cricket' }))
    const text = visible(html)
    const fixtures = forecastResultFixtures(html)
    expect(rows.length).toBeGreaterThan(DEFAULT_PAGE_SIZE)
    expect(fixtures).toEqual(rows.slice(0, DEFAULT_PAGE_SIZE).map((row) => row.fixture))
    expect(fixtures[0]).toBe(rows[0]?.fixture)
    expect(text).toContain(`1–${DEFAULT_PAGE_SIZE} of ${rows.length.toLocaleString('en-GB')}`)
    expect(html).toContain('Filter forecasts')
    expect(html).toContain('Rows per page')
  })

  it('shows chess games newest first on the default page', () => {
    const rows = forecastResultRows('chess')
    const html = renderToStaticMarkup(createElement(ForecastResults, { rows, sport: 'chess' }))
    const fixtures = forecastResultFixtures(html)
    expect(rows.length).toBeGreaterThan(1)
    expect(rows.length).toBeLessThanOrEqual(DEFAULT_PAGE_SIZE)
    expect(fixtures).toEqual(rows.map((row) => row.fixture))
    expect(fixtures[0]).toBe(rows[0]?.fixture)
    expect(visible(html)).toContain(`1–${rows.length} of ${rows.length}`)
    expect(html).toContain('Player')
  })
})
