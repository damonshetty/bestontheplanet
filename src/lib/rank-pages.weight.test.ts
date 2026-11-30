import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { RankingBoard } from '@/components/ranking-board'
import type { BoardRow } from '@/lib/data'

import { RANK_PAGE_SIZE, rankWindow } from './rank-pages'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) =>
    createElement('a', { href: typeof href === 'string' ? href : '', ...rest }, children),
}))

function row(index: number): BoardRow {
  return {
    personId: index,
    personCode: `BOTP-CRI-${index}`,
    name: `Player ${index} of the long cricket list`,
    slug: `player-${index}`,
    isDemo: false,
    rank: index,
    score: 80 - index / 100,
    movement: index % 5 === 0 ? 1 : 0,
    movementLabel: index % 5 === 0 ? 'up' : 'unchanged',
    resultCount: 12,
    coverage: 1,
    excludedInputs: [],
    elo: 1600,
    ratingDeviation: 80,
    ratingLow: 1500,
    ratingHigh: 1700,
    rankLow: index,
    rankHigh: index,
    lastResultDate: '2026-10-01',
    components: [],
    nationality: index % 3 === 0 ? 'India' : 'England',
    age: 28,
    form: [0.2, 0.5, 1, 0, 0.5, 1, 0.2, 0.8],
  }
}

function boardBytes(count: number): number {
  const rows = Array.from({ length: count }, (_, index) => row(index + 1))
  return Buffer.byteLength(renderToStaticMarkup(createElement(RankingBoard, { rows, category: 'cricket' })), 'utf8')
}

describe('ranking board weight', () => {
  it('keeps one page of a 1139-row board far smaller than the whole list', () => {
    const full = boardBytes(1139)
    const window = rankWindow(1139, 1)!
    const page = boardBytes(window.end - window.start)
    expect(window.end - window.start).toBe(RANK_PAGE_SIZE)
    // renderToStaticMarkup on 28 Nov 2026: 1139 rows = 965527 bytes, 40 rows = 34713 bytes.
    // The page budget is that measurement plus a quarter, so a return to the full list fails
    // and a modest markup change does not.
    expect(full).toBeGreaterThan(965_527 * 0.9)
    expect(page).toBeLessThan(Math.ceil(34_713 * 1.25))
  })
})
