import { challengerForDate, logisticForRow, type FeatureRow } from '../challengers/study'
import { ratingGap } from '../challengers/walk'
import type { BacktestRecord } from '../backtests/types'
import type { LiveTrack } from '../live/types'
import { expandRow, type FeatureCache } from './features'
import type { ChallengerForecastFn, Sport } from './ledger'

function homeSign(homeId: string | null, sideA: string, sideB: string): number {
  if (homeId === sideA) return 1
  if (homeId === sideB) return -1
  return 0
}

/**
 * Challenger probabilities for one fixture, in the champion's outcome order.
 * The fit uses cached feature rows dated strictly before the UK start date.
 * The rating gap uses results strictly before that date as well.
 * The champion prediction is only read, to copy its outcome order.
 */
export function challengerForecaster(input: {
  cache: FeatureCache
  cricketRecords: BacktestRecord[]
  chessRecords: BacktestRecord[]
}): ChallengerForecastFn {
  const rows: Record<Sport, FeatureRow[]> = {
    cricket: input.cache.cricket.map((row) => expandRow('cricket', row)),
    chess: input.cache.chess.map((row) => expandRow('chess', row)),
  }
  const fits = new Map<string, ReturnType<typeof challengerForDate>>()
  return ({ sport, fixture, prediction, startsOn }) => {
    const key = sport + ':' + startsOn
    let model = fits.get(key)
    if (!model) {
      model = challengerForDate(sport, rows[sport], startsOn)
      fits.set(key, model)
    }
    const named = prediction.probabilities.map((outcome) => outcome.id).filter((id) => id !== 'draw')
    if (named.length !== 2) throw new Error('Locked prediction ' + prediction.id + ' does not have two sides.')
    const sideA =
      sport === 'chess'
        ? (fixture.entrants.find((entrant) => entrant.side === 'a')?.personId ?? named[0])
        : [...named].sort((left, right) => left.localeCompare(right))[0]
    const sideB = named.find((id) => id !== sideA) ?? named[1]
    const records = sport === 'cricket' ? input.cricketRecords : input.chessRecords
    const config = input.cache.champions[sport].parameters
    const gap = ratingGap({ config, records, startsOn, sideA, sideB })
    const home = sport === 'cricket' ? homeSign(fixture.homeId, sideA, sideB) : 0
    const order = sport === 'chess' ? [sideA, 'draw', sideB] : [sideA, sideB]
    const values = logisticForRow(model, {
      id: prediction.id,
      date: startsOn,
      sport,
      format: sport === 'chess' ? 'classical' : (fixture.cricketFormat ?? 't20'),
      sideA,
      sideB,
      gap,
      home,
      actual: 0,
      champion: [],
      outcomeIds: order,
    })
    const byId = new Map(order.map((id, index) => [id, values[index]]))
    const probabilities = prediction.probabilities.map((outcome) => {
      const value = byId.get(outcome.id)
      if (value == null) throw new Error('Challenger is missing ' + outcome.id + ' on ' + prediction.id + '.')
      return { id: outcome.id, probability: value }
    })
    const trainN = rows[sport].filter((row) => row.date < startsOn).length
    return { probabilities, trainedBefore: startsOn, trainN, homeUsed: model.homeUsed }
  }
}

export function championMismatch(cache: FeatureCache, track: LiveTrack): string[] {
  const notes: string[] = []
  for (const sport of ['cricket', 'chess'] as const) {
    const champion = track.models.find((model) => model.sport === sport && model.role === 'champion')
    if (champion && champion.id !== cache.champions[sport].id) {
      notes.push(sport + ': feature cache was built for ' + cache.champions[sport].id + ', champion is now ' + champion.id + '.')
    }
  }
  return notes
}
