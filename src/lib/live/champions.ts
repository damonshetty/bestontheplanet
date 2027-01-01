/**
 * Live forecast champions after the January 2027 Glicko-2 promotion.
 * Held-out figures are copied from PR #83 / data/research/accuracy-2026-12.json
 * on branch cursor/accuracy-research-2026-12-5632. They are not recomputed here.
 */

export const CRICKET_ELO_MODEL_ID = 'cricket-0.2.0-draft'
export const CRICKET_ELO_VERSION = '0.2.0-draft'
export const CHESS_ELO_MODEL_ID = 'chess-0.3.0-draft'
export const CHESS_ELO_VERSION = '0.3.0-draft'

export const LIVE_CRICKET_CHAMPION_ID = 'cricket-0.3.0-draft'
export const LIVE_CRICKET_CHAMPION_VERSION = '0.3.0-draft'
export const LIVE_CHESS_CHAMPION_ID = 'chess-0.4.0-draft'
export const LIVE_CHESS_CHAMPION_VERSION = '0.4.0-draft'

export const GLICKO_PROMOTION_RESEARCH = {
  source: 'PR #83, docs/live/accuracy-research-2026-12.md',
  cricket: {
    heldOutN: 753,
    heldOutFrom: '2026-01-04',
    heldOutTo: '2026-12-21',
    logLoss: 0.5688842601660552,
    brier: 0.39165433191694216,
    accuracy: 0.6826029216467463,
    previousLogLoss: 0.657910513894483,
    previousBrier: 0.46586870232255057,
    gain: 0.08902625372842717,
    gainLow: 0.06759811450022829,
    gainHigh: 0.11179404938275123,
    homeElo: 60,
  },
  chess: {
    heldOutN: 753,
    heldOutFrom: '2025-11-01',
    heldOutTo: '2026-12-29',
    logLoss: 0.9155993407296539,
    brier: 0.5457495191193634,
    accuracy: 0.6122177954847278,
    previousLogLoss: 0.9301932843519752,
    previousBrier: 0.5520093467753722,
    gain: 0.014593943622322041,
    gainLow: 0.004725211478136912,
    gainHigh: 0.024266786248530278,
    drawPicks: 748,
  },
} as const

export function isGlickoChampion(model: { parameters?: { forecast?: { engine?: string } }; id?: string }): boolean {
  return model.parameters?.forecast?.engine === 'glicko-2' || model.id === LIVE_CRICKET_CHAMPION_ID || model.id === LIVE_CHESS_CHAMPION_ID
}
