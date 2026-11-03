import { describe, expect, it } from 'vitest'

import { raceColour, raceColoursPassContrast, raceFrames, raceSvg, type RaceSnapshot } from './race'

function snap(partial: Partial<RaceSnapshot> & Pick<RaceSnapshot, 'asOf' | 'rows'>): RaceSnapshot {
  return { computedAt: '2026-10-01T00:00:00.000Z', kind: 'weekly', ...partial }
}

describe('rank race', () => {
  it('keeps the newest snapshot on a date and the top ten ranked names', () => {
    const rows = Array.from({ length: 12 }, (_, index) => ({
      personCode: `p${index + 1}`,
      name: `Player ${index + 1}`,
      rank: index + 1,
      score: 100 - index,
      isDemo: true,
    }))
    const frames = raceFrames([
      snap({ asOf: '2026-09-01', computedAt: '2026-09-01T00:00:00.000Z', rows: [{ ...rows[0], rank: 2, name: 'Old' }] }),
      snap({ asOf: '2026-09-01', computedAt: '2026-09-02T00:00:00.000Z', rows }),
      snap({
        asOf: '2026-10-24',
        kind: 'recompute',
        rows: [{ personCode: 'p1', name: 'Player 1', rank: 1, score: 90, isDemo: true }],
      }),
      snap({ asOf: '2026-08-01', rows: [{ personCode: 'x', name: 'Unranked', rank: null, score: null, isDemo: false }] }),
    ])
    expect(frames.map((frame) => frame.asOf)).toEqual(['2026-09-01', '2026-10-24'])
    expect(frames[0].entries).toHaveLength(10)
    expect(frames[0].entries[0].name).toBe('Player 1')
    expect(frames[0].entries.some((entry) => entry.name === 'Old' || entry.name === 'Player 11')).toBe(false)
    expect(frames[0].entries.every((entry) => entry.isDemo)).toBe(true)
    expect(raceSvg(frames[1])).toContain('Player 1')
    expect(raceSvg(frames[1])).not.toContain('<script')
  })

  it('uses accessible colours and escapes a name in the export', () => {
    expect(raceColoursPassContrast()).toBe(true)
    expect(RACE_SAFE.has(raceColour('BOTP-DEMO-SNK-A'))).toBe(true)
    const svg = raceSvg({
      asOf: '2026-10-24',
      kind: 'weekly',
      entries: [{ personCode: 'a', name: 'A & B <demo>', rank: 1, score: 10, isDemo: true, colour: '#f0c14d' }],
    })
    expect(svg).toContain('A &amp; B &lt;demo&gt;')
  })
})

const RACE_SAFE = new Set(['#f0c14d', '#8ec8ff', '#ffb8aa', '#b6f3cf', '#e7c4ff', '#ffe08a', '#9ae0ff', '#ffd0b0', '#d5f5a2', '#ffc0d4'])
