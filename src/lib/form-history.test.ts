import { describe, expect, it } from 'vitest'

import { chartGeometry, formHistory, type HistoryInput } from './form-history'

const r = (id: number, eventDate: string, outcome: string | null, sourceUrl: string | null = 'https://example.org/r'): HistoryInput => ({ id, eventName: `Demo Event ${id}`, eventDate, outcome, sourceUrl })

describe('form history', () => {
  it('uses only sourced, dated results with an outcome, and counts what it left out', () => {
    const h = formHistory([r(1, '2026-01-01', 'win'), r(2, '2026-02-01', 'loss', null), r(3, '', 'win'), r(4, '2026-03-01', null), r(5, '2026-04-01', 'draw')])
    expect(h.points.map((p) => p.id)).toEqual([1, 5])
    expect(h.left).toEqual({ noSource: 1, noDate: 1, noOutcome: 1 })
  })
  it('shows an empty state below the minimum instead of a chart', () => {
    const h = formHistory([r(1, '2026-01-01', 'win'), r(2, '2026-02-01', 'loss')])
    expect(h.enough).toBe(false)
    expect(chartGeometry(h)).toBeNull()
    expect(formHistory([]).points).toEqual([])
  })
  it('averages the last results for the trend and starts it only once there are enough', () => {
    const h = formHistory([r(1, '2026-01-01', 'win'), r(2, '2026-02-01', 'loss'), r(3, '2026-03-01', 'win'), r(4, '2026-04-01', 'win')])
    expect(h.trend).toHaveLength(1)
    expect(h.trend[0].map((t) => t.date)).toEqual(['2026-03-01', '2026-04-01'])
    expect(h.trend[0][0].value).toBeCloseTo(2 / 3)
    expect(h.trend[0][1].value).toBeCloseTo(3 / 4)
  })
  it('never draws the trend across a long gap with no results', () => {
    const early = [r(1, '2020-01-01', 'win'), r(2, '2020-02-01', 'win'), r(3, '2020-03-01', 'win'), r(7, '2020-04-01', 'win')]
    const late = [r(4, '2026-01-01', 'loss'), r(5, '2026-02-01', 'loss'), r(6, '2026-03-01', 'loss'), r(8, '2026-04-01', 'loss')]
    const h = formHistory([...late, ...early])
    expect(h.trend).toHaveLength(2)
    expect(h.trend[1][0].value).toBe(0)
    const g = chartGeometry(h)!
    expect(g.lines).toHaveLength(2)
    expect(g.lines.every((d) => d.startsWith('M'))).toBe(true)
  })
})
