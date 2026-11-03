import { describe, expect, it } from 'vitest'

import { formCalendar, formTally } from './heatmap'

describe('form calendar', () => {
  it('marks wins, losses and draws with a letter, and keeps two results on one day', () => {
    const weeks = formCalendar([
      { date: '2026-10-05', eventName: 'Demo Crown', outcome: 'win', position: null },
      { date: '2026-10-06', eventName: 'Demo Open', outcome: 'loss', position: null },
      { date: '2026-10-07', eventName: 'Demo Draw', outcome: 'draw', position: null },
      { date: '2026-10-07', eventName: 'Demo Late', outcome: 'win', position: null },
      { date: '2026-10-08', eventName: 'Demo Grand Prix', outcome: null, position: 2 },
      { date: 'not-a-date', eventName: 'Skipped', outcome: 'win', position: null },
    ])
    const cells = weeks.flatMap((week) => week.days).filter((day) => day != null)
    expect(cells.map((cell) => `${cell.date}:${cell.glyph}`)).toEqual(['2026-10-05:W', '2026-10-06:L', '2026-10-07:2', '2026-10-08:2'])
    const mixed = cells.find((cell) => cell.date === '2026-10-07')
    expect(mixed?.label).toContain('draw, Demo Draw')
    expect(mixed?.label).toContain('win, Demo Late')
    expect(cells.find((cell) => cell.date === '2026-10-05')?.glyph).toBe('W')
    expect(formTally([{ date: '2026-10-05', eventName: 'A', outcome: 'win', position: null }, { date: '2026-10-06', eventName: 'B', outcome: 'loss', position: null }, { date: '2026-10-07', eventName: 'C', outcome: 'draw', position: null }])).toEqual({
      wins: 1,
      losses: 1,
      draws: 1,
      other: 0,
    })
  })
})
