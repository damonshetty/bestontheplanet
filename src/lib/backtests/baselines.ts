import { drawNu } from '../scoring/adapters'
import type { ScoringConfig } from '../scoring/types'
import type { ScoredEvent } from '../predictions/backtest'
import { davidsonProbabilities } from '../predictions/forecast'
import { aggregateMetrics, soleAccuracy, type AggregateMetrics } from '../predictions/metrics'
import type { BacktestRecord } from './types'

export type BaselineMetrics = AggregateMetrics & {
  name: string
  note: string
}

export type MatchContext = {
  homeId: string | null
  whiteId?: string
  blackId?: string
  whiteElo?: number
  blackElo?: number
  format?: string
  fullMember?: boolean
  venue?: string | null
}

export function contextByMatch(records: BacktestRecord[]): Map<string, MatchContext> {
  return new Map(
    records.map((record) => [
      record.matchId,
      {
        homeId: record.homeId,
        whiteId: record.timeControl ? record.personId : undefined,
        blackId: record.timeControl ? record.opponentId : undefined,
        whiteElo: record.whiteElo,
        blackElo: record.blackElo,
        format: record.cricketFormat,
        fullMember: record.fullMember,
        venue: record.venue ?? null,
      },
    ]),
  )
}

/**
 * Bookmaker-free baselines on the same scored events as the engine.
 * Results on the same calendar day do not update a baseline, matching the pre-match cutoff.
 */
export function baselineReport(input: {
  sport: 'cricket' | 'chess'
  config: ScoringConfig
  events: ScoredEvent[]
  context: Map<string, MatchContext>
  /** When set, earlier events still update walk-forward rates, but only these dates enter the scores. */
  scoreDates?: ReadonlySet<string>
}): BaselineMetrics[] {
  const events = [...input.events].sort((a, b) => a.date.localeCompare(b.date) || a.eventId.localeCompare(b.eventId))
  const higherEngine: Row[] = []
  const ratingOnly: Row[] = []
  const home: Row[] = []
  const homeOnly: Row[] = []
  const fideLogistic: Row[] = []
  const fideHardRows: Row[] = []
  const drawRate: Row[] = []
  const coin: Row[] = []

  let homeWins = 0
  let awayWins = 0
  let whiteWins = 0
  let draws = 0
  let blackWins = 0
  let openDate = events[0]?.date ?? ''
  const pendingHome: boolean[] = []
  const pendingChess: Array<'white' | 'draw' | 'black'> = []

  const flush = () => {
    for (const homeWon of pendingHome) {
      if (homeWon) homeWins += 1
      else awayWins += 1
    }
    for (const outcome of pendingChess) {
      if (outcome === 'white') whiteWins += 1
      else if (outcome === 'black') blackWins += 1
      else draws += 1
    }
    pendingHome.length = 0
    pendingChess.length = 0
  }

  for (const event of events) {
    if (event.date !== openDate) {
      flush()
      openDate = event.date
    }
    const context = input.context.get(event.sourceEventId)
    const selected = !input.scoreDates || input.scoreDates.has(event.date)
    const width = Math.max(1, event.forecast.outcomes.length)
    if (selected) {
      coin.push({ probabilities: event.forecast.outcomes.map(() => 1 / width), actualIndex: event.actualIndex })
      higherEngine.push({ probabilities: higherRated(event), actualIndex: event.actualIndex })
      ratingOnly.push({ probabilities: ratingOnlyProbabilities(event, input.config), actualIndex: event.actualIndex })
    }

    if (input.sport === 'cricket') {
      const probabilities = homeProbabilities(event, context?.homeId ?? null, homeWins, awayWins)
      if (selected) home.push({ probabilities, actualIndex: event.actualIndex })
      if (context?.homeId && event.forecast.outcomes.some((outcome) => outcome.id === context.homeId)) {
        if (selected) homeOnly.push({ probabilities, actualIndex: event.actualIndex })
        pendingHome.push(event.actualId === context.homeId)
      }
    } else {
      if (selected) {
        fideLogistic.push({
          probabilities: fideProbabilities(event, input.config, context),
          actualIndex: event.actualIndex,
        })
        fideHardRows.push({ probabilities: fideHard(event, context), actualIndex: event.actualIndex })
        drawRate.push({
          probabilities: drawRateProbabilities(event, context, whiteWins, draws, blackWins),
          actualIndex: event.actualIndex,
        })
      }
      const outcome = chessOutcome(event, context)
      if (outcome) pendingChess.push(outcome)
    }
  }

  const rows: BaselineMetrics[] = [
    named(
      'Higher engine rating',
      'Unique pick is the higher pre-match site Elo. Equal ratings split the two sides and are not a unique pick. Chess leaves the draw at probability 0.',
      higherEngine,
    ),
    named(
      'Rating-only logistic',
      'Davidson probabilities from the pre-match site Elos. No recent-form blend and no deviation shrink. Chess uses the draft draw ν.',
      ratingOnly,
    ),
    named('Coin flip', coinNote(coin), coin),
  ]
  if (input.sport === 'cricket') {
    rows.push(
      named(
        'Home advantage, all matches',
        'Walk-forward home win rate with one pseudo-count for home and away. Neutral matches stay at 1/2, so they have no unique pick.',
        home,
      ),
      named(
        'Home advantage, home matches only',
        'The same home rate, scored only where a home side was identified.',
        homeOnly,
      ),
    )
  } else {
    rows.push(
      named(
        'Higher FIDE rating',
        'Unique pick is the higher Elo printed on the broadcast game. That Elo is not the site rating. Equal Elos are not a pick.',
        fideHardRows,
      ),
      named(
        'FIDE logistic',
        'Davidson probabilities from those broadcast Elos and the draft classical draw ν. The ν was not fit on this sample.',
        fideLogistic,
      ),
      named(
        'Draw-rate',
        'Walk-forward share of White wins, draws and Black wins, with one pseudo-count each. Games on the same day share the rate from earlier dates.',
        drawRate,
      ),
    )
  }
  return rows
}

type Row = { probabilities: number[]; actualIndex: number }

function named(name: string, note: string, rows: Row[]): BaselineMetrics {
  return { name, note, ...aggregateMetrics(rows) }
}

function coinNote(rows: Row[]): string {
  const width = rows[0]?.probabilities.length ?? 0
  const expected = width === 0 ? null : 1 / width
  const unique = rows.reduce((sum, row) => sum + soleAccuracy(row.probabilities, row.actualIndex), 0)
  const uniqueRate = rows.length === 0 ? null : unique / rows.length
  return `Uniform over the model's ${width} outcomes. A random pick hits ${(expected ?? 0).toFixed(3)} of results in expectation. Unique-pick accuracy is ${uniqueRate == null ? 'n/a' : uniqueRate.toFixed(3)} because the probabilities are level.`
}

function higherRated(event: ScoredEvent): number[] {
  const ratings = event.forecast.ratings
  const outcomes = event.forecast.outcomes
  if (ratings.length < 2) return level(outcomes.length)
  const [left, right] = ratings
  if (Math.abs(left.rating - right.rating) <= 1e-6) {
    return outcomes.map((outcome) => (outcome.id === 'draw' ? 0 : 0.5))
  }
  const pick = left.rating > right.rating ? left.personId : right.personId
  return outcomes.map((outcome) => (outcome.id === pick ? 1 : 0))
}

function ratingOnlyProbabilities(event: ScoredEvent, config: ScoringConfig): number[] {
  const ratings = event.forecast.ratings
  const outcomes = event.forecast.outcomes
  if (ratings.length < 2) return level(outcomes.length)
  const nu = outcomes.some((outcome) => outcome.id === 'draw') ? drawNu(config.adapter, 'classical') : 0
  const probabilities = davidsonProbabilities(ratings[0].rating, ratings[1].rating, nu, config.elo.scale)
  return align(outcomes.map((outcome) => outcome.id), ratings[0].personId, ratings[1].personId, probabilities)
}

function homeProbabilities(event: ScoredEvent, homeId: string | null, homeWins: number, awayWins: number): number[] {
  const outcomes = event.forecast.outcomes
  if (!homeId || !outcomes.some((outcome) => outcome.id === homeId)) return level(outcomes.length)
  const pHome = (homeWins + 1) / (homeWins + awayWins + 2)
  return outcomes.map((outcome) => (outcome.id === homeId ? pHome : 1 - pHome))
}

function fideProbabilities(event: ScoredEvent, config: ScoringConfig, context: MatchContext | undefined): number[] {
  const outcomes = event.forecast.outcomes
  if (!context?.whiteId || !context.blackId || context.whiteElo == null || context.blackElo == null) {
    return level(outcomes.length)
  }
  const nu = drawNu(config.adapter, 'classical')
  const probabilities = davidsonProbabilities(context.whiteElo, context.blackElo, nu, config.elo.scale)
  return align(outcomes.map((outcome) => outcome.id), context.whiteId, context.blackId, probabilities)
}

function fideHard(event: ScoredEvent, context: MatchContext | undefined): number[] {
  const outcomes = event.forecast.outcomes
  if (!context?.whiteId || !context.blackId || context.whiteElo == null || context.blackElo == null) {
    return level(outcomes.length)
  }
  if (context.whiteElo === context.blackElo) {
    return outcomes.map((outcome) => (outcome.id === 'draw' ? 0 : 0.5))
  }
  const pick = context.whiteElo > context.blackElo ? context.whiteId : context.blackId
  return outcomes.map((outcome) => (outcome.id === pick ? 1 : 0))
}

function drawRateProbabilities(
  event: ScoredEvent,
  context: MatchContext | undefined,
  whiteWins: number,
  draws: number,
  blackWins: number,
): number[] {
  const outcomes = event.forecast.outcomes
  if (!context?.whiteId || !context.blackId) return level(outcomes.length)
  const total = whiteWins + draws + blackWins + 3
  const pWhite = (whiteWins + 1) / total
  const pDraw = (draws + 1) / total
  const pBlack = (blackWins + 1) / total
  return outcomes.map((outcome) => {
    if (outcome.id === 'draw') return pDraw
    if (outcome.id === context.whiteId) return pWhite
    if (outcome.id === context.blackId) return pBlack
    return 0
  })
}

function chessOutcome(event: ScoredEvent, context: MatchContext | undefined): 'white' | 'draw' | 'black' | null {
  if (!context?.whiteId || !context.blackId) return null
  if (event.actualId === 'draw') return 'draw'
  if (event.actualId === context.whiteId) return 'white'
  if (event.actualId === context.blackId) return 'black'
  return null
}

function align(
  ids: string[],
  sideA: string,
  sideB: string,
  probabilities: { aWin: number; draw: number; bWin: number },
): number[] {
  return ids.map((id) => {
    if (id === sideA) return probabilities.aWin
    if (id === sideB) return probabilities.bWin
    if (id === 'draw') return probabilities.draw
    return 0
  })
}

function level(width: number): number[] {
  const n = Math.max(1, width)
  return Array.from({ length: n }, () => 1 / n)
}
