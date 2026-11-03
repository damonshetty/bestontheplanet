import type { CallFixture, CallOutcome, CallRow } from './types'

/** The locked forecast's unique most likely outcome. A tie has no favourite. */
export function engineFavourite(outcomes: CallOutcome[]): CallOutcome | null {
  if (outcomes.length === 0) return null
  const sorted = [...outcomes].sort((left, right) => right.probability - left.probability || left.id.localeCompare(right.id))
  if (sorted.length > 1 && Math.abs(sorted[0].probability - sorted[1].probability) <= 1e-9) return null
  return sorted[0]
}

export function scoreCall(fixture: CallFixture, yourId: string | null, today: string): CallRow {
  const sameAsEngine = yourId != null && fixture.enginePickId != null ? yourId === fixture.enginePickId : null
  if (fixture.actualId) {
    return {
      fixtureId: fixture.id,
      status: 'scored',
      yourId,
      youCorrect: yourId == null ? null : yourId === fixture.actualId,
      engineCorrect: fixture.enginePickId == null ? null : fixture.enginePickId === fixture.actualId,
      sameAsEngine,
    }
  }
  return {
    fixtureId: fixture.id,
    status: fixture.startsOn > today ? 'open' : 'waiting',
    yourId,
    youCorrect: null,
    engineCorrect: null,
    sameAsEngine,
  }
}

export function summariseCalls(rows: CallRow[]): {
  you: { correct: number; scored: number }
  engine: { correct: number; scored: number }
} {
  const yours = rows.filter((row) => row.youCorrect != null)
  const engine = rows.filter((row) => row.engineCorrect != null)
  return {
    you: { correct: yours.filter((row) => row.youCorrect).length, scored: yours.length },
    engine: { correct: engine.filter((row) => row.engineCorrect).length, scored: engine.length },
  }
}
