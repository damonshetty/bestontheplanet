import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { CHALLENGER_LOG_LOSS_BAR, CHALLENGER_PROMOTION, challengerPromotionAllowed } from './promotion'
import { promotionAllowed } from '../predictions/tune'

describe('challenger promotion', () => {
  it('stays manual even when a held-out gain would clear the champion bar', () => {
    expect(CHALLENGER_PROMOTION).toBe('manual-only')
    expect(challengerPromotionAllowed()).toBe(false)
    expect(CHALLENGER_LOG_LOSS_BAR).toBe(0.01)
    expect(promotionAllowed({ improved: true, heldOutCount: 679, gain: 0.02 })).toBe(true)
  })

  it('is not imported by the live cycle', () => {
    const job = readFileSync('src/lib/live/job.ts', 'utf8')
    const cycle = readFileSync('src/lib/live/cycle.ts', 'utf8')
    for (const source of [job, cycle]) {
      expect(source).not.toContain('challengers/')
      expect(source).not.toContain('challenger-shadow')
      expect(source).not.toContain('data/live/challengers')
    }
  })

  it('lets the nightly job persist chess state without promoting a challenger', () => {
    const nightly = readFileSync('src/scripts/refresh-nightly.ts', 'utf8')
    expect(nightly).toContain('refreshChessModelState')
    expect(nightly).not.toContain('challengerPromotion')
    expect(nightly).not.toContain('challengers/')
    expect(nightly).not.toContain('data/live/challengers.json')
  })
})
