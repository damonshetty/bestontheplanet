import type { BacktestRecord } from '../backtests/types'
import { ukDay } from '../format'
import type { ScoringConfig } from '../scoring/types'
import { CHALLENGER_PROMOTION, CHALLENGER_PROMOTION_NOTE } from './promotion'
import { challengerForDate, logisticForRow, type FeatureRow } from './study'
import type { ChallengerMatchPublic, ChallengerPublic, ChallengerStudyPublic } from './types'
import { ratingGap } from './walk'

export type ShadowFixture = {
  id: string
  sport: 'cricket' | 'chess'
  name: string
  startsAt: string
  entrants: { personId: string; side: 'a' | 'b' }[]
  cricketFormat?: 'test' | 'odi' | 't20' | null
  homeId: string | null
}

export type ShadowPrediction = {
  id: string
  fixtureId: string
  sport: 'cricket' | 'chess'
  modelId: string
  modelVersion: string
  probabilities: { id: string; probability: number }[]
}

function homeSign(homeId: string | null, sideA: string, sideB: string): number {
  if (homeId === sideA) return 1
  if (homeId === sideB) return -1
  return 0
}

function roundOutcomes(ids: string[], values: number[]): { id: string; probability: number }[] {
  const rounded = values.map((value) => Math.round(value * 1_000_000) / 1_000_000)
  const drift = Math.round((1 - rounded.reduce((sum, value) => sum + value, 0)) * 1_000_000) / 1_000_000
  const last = rounded.length - 1
  rounded[last] = Math.round((rounded[last] + drift) * 1_000_000) / 1_000_000
  return ids.map((id, index) => ({ id, probability: rounded[index] }))
}

/**
 * Challenger probabilities for locked fixtures. Champion probabilities are
 * copied and not recomputed. The returned list is a new object.
 */
export function challengerMatches(input: {
  sport: 'cricket' | 'chess'
  config: ScoringConfig
  records: BacktestRecord[]
  rows: FeatureRow[]
  fixtures: ShadowFixture[]
  predictions: ShadowPrediction[]
}): ChallengerMatchPublic[] {
  const fixtures = new Map(input.fixtures.map((fixture) => [fixture.id, fixture]))
  const fits = new Map<string, ReturnType<typeof challengerForDate>>()
  const matches: ChallengerMatchPublic[] = []
  for (const prediction of input.predictions) {
    if (prediction.sport !== input.sport) continue
    const fixture = fixtures.get(prediction.fixtureId)
    if (!fixture) throw new Error(`No fixture for locked prediction ${prediction.id}.`)
    const startsOn = ukDay(fixture.startsAt) ?? fixture.startsAt.slice(0, 10)
    let model = fits.get(startsOn)
    if (!model) {
      model = challengerForDate(input.sport, input.rows, startsOn)
      fits.set(startsOn, model)
    }
    const named = prediction.probabilities.map((outcome) => outcome.id).filter((id) => id !== 'draw')
    if (named.length !== 2) throw new Error(`Locked prediction ${prediction.id} does not have two sides.`)
    const sideA =
      input.sport === 'chess'
        ? (fixture.entrants.find((entrant) => entrant.side === 'a')?.personId ?? named[0])
        : [...named].sort((left, right) => left.localeCompare(right))[0]
    const sideB = named.find((id) => id !== sideA) ?? named[1]
    const gap = ratingGap({
      config: input.config,
      records: input.records,
      startsOn,
      sideA,
      sideB,
    })
    const home = input.sport === 'cricket' ? homeSign(fixture.homeId, sideA, sideB) : 0
    const order = input.sport === 'chess' ? [sideA, 'draw', sideB] : [sideA, sideB]
    const probabilities = logisticForRow(model, {
      id: prediction.id,
      date: startsOn,
      sport: input.sport,
      format: input.sport === 'chess' ? 'classical' : (fixture.cricketFormat ?? 't20'),
      sideA,
      sideB,
      gap,
      home,
      actual: 0,
      champion: [],
      outcomeIds: order,
    })
    const byId = new Map(roundOutcomes(order, probabilities).map((outcome) => [outcome.id, outcome.probability]))
    matches.push({
      id: prediction.id,
      sport: input.sport,
      fixture: fixture.name,
      format: input.sport === 'chess' ? 'classical' : (fixture.cricketFormat ?? null),
      startsAt: fixture.startsAt,
      championModel: prediction.modelId,
      trainedBefore: startsOn,
      homeUsed: model.homeUsed,
      sides: prediction.probabilities.map((outcome) => {
        const logistic = byId.get(outcome.id)
        if (logistic == null) throw new Error(`Challenger is missing ${outcome.id} on ${prediction.id}.`)
        return { id: outcome.id, champion: outcome.probability, logistic }
      }),
    })
  }
  return matches.sort((left, right) => left.startsAt.localeCompare(right.startsAt) || left.fixture.localeCompare(right.fixture))
}

export function publicReport(studies: ChallengerStudyPublic[], matches: ChallengerMatchPublic[]): ChallengerPublic {
  return {
    schema: 'challenger-public/1',
    promotion: CHALLENGER_PROMOTION,
    promotionNote: CHALLENGER_PROMOTION_NOTE,
    studies,
    matches,
  }
}
