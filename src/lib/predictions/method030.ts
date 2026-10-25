import { daysBetween, monthsToDays } from '../scoring/dates'
import type { CricketFormat, EngineResult, ScoreOutput, ScoringConfig } from '../scoring/types'
import { blendedSide, davidsonProbabilities, shrinkPair, type ForecastContext } from './forecast'

/**
 * Method 0.3.0-draft for the cricket and chess studies.
 * Home, Test ν, White’s offset and the draw curve are fit on earlier dates only.
 * A neutral cricket venue adds 0. The published 0.2.0 config leaves this path off.
 */

export const METHOD_030 = '0.3.0-draft'
export const FORMAT_PRIOR_GAMES = 6

export const CRICKET_HOME_GRID = [-40, -20, 0, 20, 40, 60, 80, 100, 120, 140, 160] as const
export const CRICKET_TEST_NU_GRID = [0.05, 0.15, 0.3, 0.5, 0.8, 1.2, 1.8, 2.5] as const
export const CHESS_WHITE_GRID = [0, 15, 30, 45, 60, 80] as const
export const CHESS_NU0_GRID = [0.4, 0.8, 1.2, 1.8, 2.4, 3.2] as const
export const CHESS_NU_SLOPE_GRID = [0, 0.25, 0.5, 1, 1.5] as const

export const CRICKET_CONTEXT_DEFAULT = { homeElo: 0, testNu: 0.5 }
export const CHESS_CONTEXT_DEFAULT = { whiteElo: 0, nu0: 0.55, nuSlope: 0 }

const FLOOR = 1e-15
const TIE = 1e-6

export type ContextFit = {
  /** Expanding fits are updated after each earlier date. Frozen fits stop at the training prefix. */
  mode: 'expanding' | 'frozen'
  matchesUsed: number
  homeElo?: number
  testNu?: number
  whiteElo?: number
  nu0?: number
  nuSlope?: number
}

export type ContextFitRow = {
  ratingA: number
  ratingB: number
  rdA: number
  rdB: number
  home: 'a' | 'b' | null
  white: 'a' | 'b' | null
  format: CricketFormat | null
  actual: 'a' | 'b' | 'draw'
  scale: number
}

export type WalkMatchContext = {
  homeId?: string | null
  whiteId?: string | null
}

type CricketParams = { homeElo: number; testNu: number }
type ChessParams = { whiteElo: number; nu0: number; nuSlope: number }

export function method030(base: ScoringConfig, sport: 'cricket' | 'chess'): ScoringConfig {
  const cricket = sport === 'cricket'
  return {
    ...base,
    version: METHOD_030,
    forecast: {
      recentWeightFactor: base.forecast?.recentWeightFactor ?? 1,
      separateFormatRatings: cricket,
      formatPriorGames: FORMAT_PRIOR_GAMES,
      cricketContext: cricket,
      chessContext: sport === 'chess',
    },
    notes: [
      ...base.notes,
      cricket
        ? '0.3.0-draft keeps a separate Elo track per format and shrinks it toward the pooled rating with a prior of 6 matches. A home offset is fit on earlier home matches and is 0 at a neutral venue. Tests use a Davidson draw parameter fit on earlier Tests. Limited-overs matches stay two-way.'
        : '0.3.0-draft fits a White first-move Elo offset and a Davidson ν of the form nu0 + slope × (average rating − 1500) / 400, with slope held at or above 0 so draws can rise with the rating. Both are fit on earlier games. The cold start is White 0 and the published classical ν 0.55.',
    ],
  }
}

/** Davidson ν. Slope at or above 0 makes a higher-rated pair at least as drawish as a lower-rated pair. */
export function chessDrawNu(nu0: number, slope: number, averageRating: number): number {
  const level = (averageRating - 1500) / 400
  return Math.max(0.02, nu0 + Math.max(0, slope) * level)
}

export function mixFormatRating(pooled: number, games: number, formatRating: number, prior: number): number {
  const weight = games + prior
  if (weight <= 0) return pooled
  return (games * formatRating + prior * pooled) / weight
}

export function contextProbabilities(row: Pick<ContextFitRow, 'ratingA' | 'ratingB' | 'rdA' | 'rdB' | 'scale' | 'actual'> & {
  bonusA: number
  bonusB: number
  nu: number
}): { aWin: number; draw: number; bWin: number } {
  const shrunk = shrinkPair(row.ratingA + row.bonusA, row.ratingB + row.bonusB, row.rdA, row.rdB)
  return davidsonProbabilities(shrunk.a, shrunk.b, row.nu, row.scale)
}

export function fitCricket(rows: ContextFitRow[]): CricketParams {
  const fit = createCricketCells()
  for (const row of rows) fit.add(row)
  return fit.params()
}

export function fitChess(rows: ContextFitRow[]): ChessParams {
  const fit = createChessCells()
  for (const row of rows) fit.add(row)
  return fit.params()
}

type CellFit<Params> = {
  add: (row: ContextFitRow) => void
  params: () => Params
  get count(): number
}

export function openMethod030(input: {
  config: ScoringConfig
  results: EngineResult[]
  matchContext?: ReadonlyMap<string, WalkMatchContext>
  structuralTrainDates?: ReadonlySet<string>
}): Method030Session | null {
  const forecast = input.config.forecast
  const fitCricketContext = Boolean(forecast?.cricketContext)
  const fitChessContext = Boolean(forecast?.chessContext)
  const mix = Boolean(forecast?.separateFormatRatings)
  if (!fitCricketContext && !fitChessContext && !mix) return null
  if (fitCricketContext && !input.matchContext) {
    throw new Error('0.3.0 cricket needs a match context so a neutral venue can stay at home offset 0.')
  }
  return new Method030Session(input.config, input.results, input.matchContext, input.structuralTrainDates, {
    fitCricketContext,
    fitChessContext,
    mix,
  })
}

export class Method030Session {
  private readonly prior: number
  private readonly scale: number
  private readonly cricketCells: CellFit<CricketParams> | null
  private readonly chessCells: CellFit<ChessParams> | null
  private readonly tracksByAsOf = new Map<string, Map<string, Map<CricketFormat, { rating: number; games: number }>>>()
  private readonly formatRows: EngineResult[]
  private pending: ContextFitRow[] = []
  private openDate = ''
  private started = false
  private frozen = false
  private stash: Omit<ContextFitRow, 'actual'> | null = null
  private matchesUsed = 0

  constructor(
    private readonly config: ScoringConfig,
    private readonly results: EngineResult[],
    private readonly matchContext: ReadonlyMap<string, WalkMatchContext> | undefined,
    private readonly structuralTrainDates: ReadonlySet<string> | undefined,
    private readonly flags: { fitCricketContext: boolean; fitChessContext: boolean; mix: boolean },
  ) {
    this.prior = config.forecast?.formatPriorGames ?? FORMAT_PRIOR_GAMES
    this.scale = config.elo.scale
    this.cricketCells = flags.fitCricketContext ? createCricketCells() : null
    this.chessCells = flags.fitChessContext ? createChessCells() : null
    this.formatRows = results
      .filter((result) => result.cricketFormat && result.opponentId && result.outcome)
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate) || a.id.localeCompare(b.id))
  }

  observes(date: string): boolean {
    return Boolean(this.structuralTrainDates?.has(date))
  }

  forecastContext(args: {
    date: string
    eventId: string
    results: EngineResult[]
    sideA: string
    sideB: string
    asOf: string
    prepared: ScoreOutput
  }): ForecastContext {
    this.roll(args.date)
    if (this.structuralTrainDates && !this.structuralTrainDates.has(args.date)) this.frozen = true
    const a = blendedSide(this.config, this.results, args.prepared, args.sideA, args.asOf)
    const b = blendedSide(this.config, this.results, args.prepared, args.sideB, args.asOf)
    const format = args.results.find((result) => result.cricketFormat)?.cricketFormat ?? null
    const context = this.matchContext?.get(args.eventId)
    const homeId = context?.homeId ?? null
    const whiteId = context?.whiteId ?? args.results.find((result) => result.timeControl)?.personId ?? null
    const home = homeId === args.sideA ? 'a' : homeId === args.sideB ? 'b' : null
    const white = whiteId === args.sideA ? 'a' : whiteId === args.sideB ? 'b' : null
    let ratingA = a.blended
    let ratingB = b.blended
    if (this.flags.mix && format) {
      const tracks = this.tracks(args.asOf)
      ratingA = this.mixed(a.blended, tracks.get(args.sideA)?.get(format))
      ratingB = this.mixed(b.blended, tracks.get(args.sideB)?.get(format))
    }
    const cricket = this.flags.fitCricketContext ? (this.cricketCells?.params() ?? CRICKET_CONTEXT_DEFAULT) : null
    const chess = this.flags.fitChessContext ? (this.chessCells?.params() ?? CHESS_CONTEXT_DEFAULT) : null
    const bonusA = cricket ? (home === 'a' ? cricket.homeElo : 0) : chess && white === 'a' ? chess.whiteElo : 0
    const bonusB = cricket ? (home === 'b' ? cricket.homeElo : 0) : chess && white === 'b' ? chess.whiteElo : 0
    const nu = cricket
      ? format === 'test'
        ? cricket.testNu
        : 0
      : chess
        ? chessDrawNu(chess.nu0, chess.nuSlope, (ratingA + ratingB) / 2)
        : undefined
    this.stash = {
      ratingA,
      ratingB,
      rdA: a.rd,
      rdB: b.rd,
      home,
      white,
      format,
      scale: this.scale,
    }
    const forecast: ForecastContext = { ratingA, ratingB, bonusA, bonusB }
    if (nu !== undefined) forecast.nu = nu
    return forecast
  }

  note(actualId: string | null, sideA: string, sideB: string): void {
    const stash = this.stash
    this.stash = null
    if (!stash || (actualId !== 'draw' && actualId !== sideA && actualId !== sideB)) return
    if (!this.flags.fitCricketContext && !this.flags.fitChessContext) return
    const actual = actualId === 'draw' ? 'draw' : actualId === sideA ? 'a' : 'b'
    if (this.flags.fitCricketContext && actual === 'draw' && stash.format !== 'test') return
    this.pending.push({ ...stash, actual })
  }

  finish(): ContextFit {
    if (!this.frozen) this.flush()
    this.pending = []
    return this.snapshot()
  }

  private roll(date: string): void {
    if (!this.started) {
      this.started = true
      this.openDate = date
      return
    }
    if (date === this.openDate) return
    if (!this.frozen) this.flush()
    this.pending = []
    this.openDate = date
  }

  private flush(): void {
    for (const row of this.pending) {
      this.cricketCells?.add(row)
      this.chessCells?.add(row)
      this.matchesUsed += 1
    }
  }

  private snapshot(): ContextFit {
    const cricket = this.cricketCells?.params()
    const chess = this.chessCells?.params()
    return {
      mode: this.frozen ? 'frozen' : 'expanding',
      matchesUsed: this.matchesUsed,
      homeElo: cricket?.homeElo,
      testNu: cricket?.testNu,
      whiteElo: chess?.whiteElo,
      nu0: chess?.nu0,
      nuSlope: chess?.nuSlope,
    }
  }

  private mixed(pooled: number, track: { rating: number; games: number } | undefined): number {
    return mixFormatRating(pooled, track?.games ?? 0, track?.rating ?? this.config.elo.initial, this.prior)
  }

  private tracks(asOf: string): Map<string, Map<CricketFormat, { rating: number; games: number }>> {
    const cached = this.tracksByAsOf.get(asOf)
    if (cached) return cached
    const built = formatTracks(this.config, this.formatRows, asOf)
    this.tracksByAsOf.set(asOf, built)
    return built
  }
}

function kFor(tier: number, kFactor: number): number {
  const clamped = Math.min(5, Math.max(1, Number.isFinite(tier) ? tier : 1))
  const scaled = (clamped / 3) * kFactor
  return Math.min(kFactor * 1.5, Math.max(kFactor * 0.5, scaled))
}

function formatTracks(
  config: ScoringConfig,
  rows: EngineResult[],
  asOf: string,
): Map<string, Map<CricketFormat, { rating: number; games: number }>> {
  const windowDays = monthsToDays(config.windowMonths)
  const state = new Map<string, Map<CricketFormat, { rating: number; games: number }>>()
  const read = (id: string, format: CricketFormat) => {
    let player = state.get(id)
    if (!player) {
      player = new Map()
      state.set(id, player)
    }
    let track = player.get(format)
    if (!track) {
      track = { rating: config.elo.initial, games: 0 }
      player.set(format, track)
    }
    return track
  }
  for (const row of rows) {
    if (!row.cricketFormat || !row.opponentId || !row.outcome) continue
    if (row.status !== 'verified' || !row.secondSourceUrl) continue
    const age = daysBetween(row.eventDate, asOf)
    if (age < 0 || age > windowDays) continue
    const format = row.cricketFormat
    const weight = config.adapter?.formatWeights?.[format] ?? 1
    const k = kFor(row.eventTier, config.elo.kFactor) * weight
    const own = read(row.personId, format)
    const other = read(row.opponentId, format)
    const outcome = row.outcome === 'win' ? 1 : row.outcome === 'loss' ? 0 : 0.5
    const expected = 1 / (1 + 10 ** ((other.rating - own.rating) / config.elo.scale))
    const nextOwn = own.rating + k * (outcome - expected)
    const nextOther = other.rating + k * ((outcome === 0.5 ? 0.5 : 1 - outcome) - (1 - expected))
    own.rating = nextOwn
    own.games += 1
    other.rating = nextOther
    other.games += 1
  }
  return state
}

function lossOf(row: ContextFitRow, bonusA: number, bonusB: number, nu: number): number {
  const probabilities = contextProbabilities({ ...row, bonusA, bonusB, nu })
  const probability = row.actual === 'draw' ? probabilities.draw : row.actual === 'a' ? probabilities.aWin : probabilities.bWin
  return -Math.log(Math.min(1, Math.max(probability, FLOOR)))
}

function createCricketCells(): CellFit<CricketParams> {
  const cells = new Float64Array(CRICKET_HOME_GRID.length * CRICKET_TEST_NU_GRID.length)
  let count = 0
  return {
    add(row) {
      let index = 0
      for (const homeElo of CRICKET_HOME_GRID) {
        for (const testNu of CRICKET_TEST_NU_GRID) {
          const nu = row.format === 'test' ? testNu : 0
          cells[index] += lossOf(row, row.home === 'a' ? homeElo : 0, row.home === 'b' ? homeElo : 0, nu)
          index += 1
        }
      }
      count += 1
    },
    params() {
      if (count === 0) return { ...CRICKET_CONTEXT_DEFAULT }
      let best = 0
      for (let index = 1; index < cells.length; index += 1) {
        const betterLoss = cells[index] < cells[best] - TIE
        const tied = Math.abs(cells[index] - cells[best]) <= TIE && cricketTie(paramsAt(index), paramsAt(best))
        if (betterLoss || tied) best = index
      }
      return paramsAt(best)
    },
    get count() {
      return count
    },
  }
}

function paramsAt(index: number): CricketParams {
  const nuCount = CRICKET_TEST_NU_GRID.length
  return {
    homeElo: CRICKET_HOME_GRID[Math.floor(index / nuCount)],
    testNu: CRICKET_TEST_NU_GRID[index % nuCount],
  }
}

function cricketTie(candidate: CricketParams, best: CricketParams): boolean {
  const homeGap = Math.abs(candidate.homeElo) - Math.abs(best.homeElo)
  if (homeGap !== 0) return homeGap < 0
  const nuGap = Math.abs(candidate.testNu - 0.5) - Math.abs(best.testNu - 0.5)
  if (nuGap !== 0) return nuGap < 0
  return candidate.testNu < best.testNu
}

function createChessCells(): CellFit<ChessParams> {
  const slopeCount = CHESS_NU_SLOPE_GRID.length
  const nuCount = CHESS_NU0_GRID.length
  const cells = new Float64Array(CHESS_WHITE_GRID.length * nuCount * slopeCount)
  let count = 0
  const at = (index: number): ChessParams => {
    const block = nuCount * slopeCount
    const whiteIndex = Math.floor(index / block)
    const rest = index % block
    return {
      whiteElo: CHESS_WHITE_GRID[whiteIndex],
      nu0: CHESS_NU0_GRID[Math.floor(rest / slopeCount)],
      nuSlope: CHESS_NU_SLOPE_GRID[rest % slopeCount],
    }
  }
  return {
    add(row) {
      const average = (row.ratingA + row.ratingB) / 2
      let index = 0
      for (const whiteElo of CHESS_WHITE_GRID) {
        for (const nu0 of CHESS_NU0_GRID) {
          for (const nuSlope of CHESS_NU_SLOPE_GRID) {
            const nu = chessDrawNu(nu0, nuSlope, average)
            cells[index] += lossOf(row, row.white === 'a' ? whiteElo : 0, row.white === 'b' ? whiteElo : 0, nu)
            index += 1
          }
        }
      }
      count += 1
    },
    params() {
      if (count === 0) return { ...CHESS_CONTEXT_DEFAULT }
      let best = 0
      for (let index = 1; index < cells.length; index += 1) {
        const betterLoss = cells[index] < cells[best] - TIE
        const tied = Math.abs(cells[index] - cells[best]) <= TIE && chessTie(at(index), at(best))
        if (betterLoss || tied) best = index
      }
      return at(best)
    },
    get count() {
      return count
    },
  }
}

function chessTie(candidate: ChessParams, best: ChessParams): boolean {
  const whiteGap = Math.abs(candidate.whiteElo) - Math.abs(best.whiteElo)
  if (whiteGap !== 0) return whiteGap < 0
  const slopeGap = candidate.nuSlope - best.nuSlope
  if (slopeGap !== 0) return slopeGap < 0
  const nuGap = Math.abs(candidate.nu0 - 0.55) - Math.abs(best.nu0 - 0.55)
  if (nuGap !== 0) return nuGap < 0
  return candidate.nu0 < best.nu0
}
