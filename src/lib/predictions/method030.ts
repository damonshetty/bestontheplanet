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
/** Widened past 80 after the October 2026 fit sat on the top edge. */
export const CHESS_WHITE_GRID = [0, 15, 30, 45, 60, 80, 100, 120, 160, 200] as const
export const CHESS_NU0_GRID = [0.4, 0.8, 1.2, 1.8, 2.4, 3.2] as const
/** Widened past 1.5 after the October 2026 fit sat on the top edge. */
export const CHESS_NU_SLOPE_GRID = [0, 0.25, 0.5, 1, 1.5, 2, 3, 4, 6] as const

/** Draw probability at equal ratings for the 0.3.1 Test curve. Includes the ~0.07 rate implied by ν 0.15. */
export const CRICKET_DRAW_P0_GRID = [0.05, 0.07, 0.1, 0.15, 0.22, 0.3, 0.4] as const
export const CRICKET_DRAW_GAP_GRID = [0, 0.4, 0.8, 1.2, 2] as const
export const CRICKET_DRAW_ERA_GRID = [-0.5, -0.25, 0, 0.25] as const
export const CRICKET_DRAW_VENUE_GRID = [0, 0.5, 1] as const

export const CRICKET_CONTEXT_DEFAULT = { homeElo: 0, testNu: 0.5 }
export const CHESS_CONTEXT_DEFAULT = { whiteElo: 0, nu0: 0.55, nuSlope: 0 }
export const CRICKET_031_DEFAULT: Cricket031Params = {
  home: { test: 0, odi: 0, t20: 0 },
  p0: 0.2,
  gapSlope: 0,
  eraSlope: 0,
  venueWeight: 0,
}

const DRAW_P_MIN = 0.01
const DRAW_P_MAX = 0.8
const ERA_ORIGIN = 2015

const FLOOR = 1e-15
const TIE = 1e-6

export type ContextFit = {
  /** Expanding fits are updated after each earlier date. Frozen fits stop at the training prefix. */
  mode: 'expanding' | 'frozen'
  matchesUsed: number
  homeElo?: number
  testNu?: number
  /** 0.3.1. One home offset per format. A neutral venue still adds 0. */
  homeByFormat?: { test: number; odi: number; t20: number }
  /** 0.3.1 Test draw curve. Slope 0 and venue weight 0 leave a flat probability. */
  testDrawP0?: number
  testDrawGap?: number
  testDrawEra?: number
  testDrawVenue?: number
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
  /** Calendar year of the match. The 0.3.1 era term uses it. */
  year?: number
  /** Walk-forward shrunk draw rate at this ground, known before the match. */
  venueRate?: number
  venueKey?: string | null
}

export type WalkMatchContext = {
  homeId?: string | null
  whiteId?: string | null
  /** Cricket ground, used by the 0.3.1 venue draw rate. */
  venue?: string | null
}

type CricketParams = { homeElo: number; testNu: number }
type ChessParams = { whiteElo: number; nu0: number; nuSlope: number }

export type Cricket031Kind = 'level' | 'gap' | 'venue'

export type Cricket031Params = {
  home: { test: number; odi: number; t20: number }
  /** Draw probability at equal ratings before the era and venue mix. */
  p0: number
  gapSlope: number
  eraSlope: number
  venueWeight: number
}

export type Cricket031Grid = {
  p0: readonly number[]
  gap: readonly number[]
  era: readonly number[]
  venue: readonly number[]
}

export function cricket031Grid(kind: Cricket031Kind): Cricket031Grid {
  if (kind === 'level') return { p0: CRICKET_DRAW_P0_GRID, gap: [0], era: [0], venue: [0] }
  if (kind === 'gap') return { p0: CRICKET_DRAW_P0_GRID, gap: CRICKET_DRAW_GAP_GRID, era: [0], venue: [0] }
  return {
    p0: CRICKET_DRAW_P0_GRID,
    gap: CRICKET_DRAW_GAP_GRID,
    era: CRICKET_DRAW_ERA_GRID,
    venue: CRICKET_DRAW_VENUE_GRID,
  }
}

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

export function method031(base: ScoringConfig, kind: Cricket031Kind): ScoringConfig {
  const parent = method030(base, 'cricket')
  const version =
    kind === 'level' ? '0.3.1-level-draft' : kind === 'gap' ? '0.3.1-gap-draft' : '0.3.1-venue-draft'
  const note =
    kind === 'venue'
      ? '0.3.1-venue-draft fits a separate home Elo for Tests, ODIs and T20Is. A Test draw probability depends on the rating gap, the year and a shrunk ground rate, all fit on earlier Tests. Limited-overs matches stay two-way.'
      : kind === 'gap'
        ? '0.3.1-gap-draft fits a separate home Elo for Tests, ODIs and T20Is. A Test draw probability falls as the rating gap grows and is fit on earlier Tests. The era slope and the venue weight stay 0. Limited-overs matches stay two-way.'
        : '0.3.1-level-draft fits a separate home Elo for Tests, ODIs and T20Is and one Test draw probability, the same at every rating gap. The era slope and the venue weight stay 0. Limited-overs matches stay two-way.'
  return {
    ...parent,
    version,
    forecast: {
      recentWeightFactor: parent.forecast?.recentWeightFactor ?? 1,
      separateFormatRatings: true,
      formatPriorGames: FORMAT_PRIOR_GAMES,
      cricketContext: true,
      chessContext: false,
      cricketStudy: kind,
    },
    notes: [...parent.notes, note],
  }
}

/**
 * Test draw probability for 0.3.1.
 * At a zero gap, zero era slope and zero venue weight this is `p0`.
 * The exponent is clipped to ±2 and the probability to 0.01–0.8.
 */
export function testDrawProbability(input: {
  p0: number
  gapSlope: number
  eraSlope: number
  venueWeight: number
  ratingA: number
  ratingB: number
  scale: number
  year: number
  venueRate: number
}): number {
  const gap = Math.abs(input.ratingA - input.ratingB) / input.scale
  const era = input.eraSlope * ((input.year - ERA_ORIGIN) / 10)
  const linear = Math.min(2, Math.max(-2, -Math.max(0, input.gapSlope) * gap + era))
  const centre = input.p0 * Math.exp(linear)
  const mixed = (1 - input.venueWeight) * centre + input.venueWeight * input.venueRate
  return Math.min(DRAW_P_MAX, Math.max(DRAW_P_MIN, mixed))
}

/** Davidson ν that puts exactly `pDraw` on the draw at these ratings. */
export function nuForDrawProbability(ratingA: number, ratingB: number, scale: number, pDraw: number): number {
  const piA = 10 ** (ratingA / scale)
  const piB = 10 ** (ratingB / scale)
  const geometric = Math.sqrt(piA * piB)
  const p = Math.min(DRAW_P_MAX, Math.max(DRAW_P_MIN, pDraw))
  if (geometric <= 0) return 0
  return (p * (piA + piB)) / (geometric * (1 - p))
}

export function venueKeyOf(value: string | null | undefined): string | null {
  if (!value) return null
  const key = value.toLowerCase().replace(/\s+/g, ' ').trim()
  return key.length > 0 ? key : null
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

export function fitCricket031(rows: ContextFitRow[], kind: Cricket031Kind): Cricket031Params {
  const fit = createCricket031Cells(cricket031Grid(kind))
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
  private readonly cricket031: CellFit<Cricket031Params> | null
  private readonly chessCells: CellFit<ChessParams> | null
  private readonly tracksByAsOf = new Map<string, Map<string, Map<CricketFormat, { rating: number; games: number }>>>()
  private readonly formatRows: EngineResult[]
  private readonly testSeen = { tests: 0, draws: 0 }
  private readonly venueSeen = new Map<string, { tests: number; draws: number }>()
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
    const study = config.forecast?.cricketStudy
    this.cricketCells = flags.fitCricketContext && !study ? createCricketCells() : null
    this.cricket031 = study ? createCricket031Cells(cricket031Grid(study)) : null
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
    const study = this.cricket031?.params() ?? null
    const cricket = this.cricketCells ? (this.cricketCells.params() ?? CRICKET_CONTEXT_DEFAULT) : null
    const chess = this.flags.fitChessContext ? (this.chessCells?.params() ?? CHESS_CONTEXT_DEFAULT) : null
    const year = Number(args.date.slice(0, 4))
    const key = venueKeyOf(context?.venue)
    const venueRate = study ? this.venueRate(key) : undefined
    let bonusA = 0
    let bonusB = 0
    let nu: number | undefined
    if (study) {
      const homeValue = format ? study.home[format] : 0
      bonusA = home === 'a' ? homeValue : 0
      bonusB = home === 'b' ? homeValue : 0
      if (format === 'test') {
        const shrunk = shrinkPair(ratingA + bonusA, ratingB + bonusB, a.rd, b.rd)
        const pDraw = testDrawProbability({
          p0: study.p0,
          gapSlope: study.gapSlope,
          eraSlope: study.eraSlope,
          venueWeight: study.venueWeight,
          ratingA: shrunk.a,
          ratingB: shrunk.b,
          scale: this.scale,
          year: Number.isFinite(year) ? year : ERA_ORIGIN,
          venueRate: venueRate ?? 0.2,
        })
        nu = nuForDrawProbability(shrunk.a, shrunk.b, this.scale, pDraw)
      } else {
        nu = 0
      }
    } else if (cricket) {
      bonusA = home === 'a' ? cricket.homeElo : 0
      bonusB = home === 'b' ? cricket.homeElo : 0
      nu = format === 'test' ? cricket.testNu : 0
    } else if (chess) {
      bonusA = white === 'a' ? chess.whiteElo : 0
      bonusB = white === 'b' ? chess.whiteElo : 0
      nu = chessDrawNu(chess.nu0, chess.nuSlope, (ratingA + ratingB) / 2)
    }
    this.stash = {
      ratingA,
      ratingB,
      rdA: a.rd,
      rdB: b.rd,
      home,
      white,
      format,
      scale: this.scale,
      year: Number.isFinite(year) ? year : undefined,
      venueRate,
      venueKey: key,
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
    this.flush()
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
    this.flush()
    this.pending = []
    this.openDate = date
  }

  private flush(): void {
    for (const row of this.pending) {
      if (!this.frozen) {
        this.cricketCells?.add(row)
        this.cricket031?.add(row)
        this.chessCells?.add(row)
        this.matchesUsed += 1
      }
      if (this.cricket031 && row.format === 'test') this.observeTest(row)
    }
  }

  private snapshot(): ContextFit {
    const cricket = this.cricketCells?.params()
    const study = this.cricket031?.params()
    const chess = this.chessCells?.params()
    return {
      mode: this.frozen ? 'frozen' : 'expanding',
      matchesUsed: this.matchesUsed,
      homeElo: cricket?.homeElo,
      testNu: cricket?.testNu,
      homeByFormat: study?.home,
      testDrawP0: study?.p0,
      testDrawGap: study?.gapSlope,
      testDrawEra: study?.eraSlope,
      testDrawVenue: study?.venueWeight,
      whiteElo: chess?.whiteElo,
      nu0: chess?.nu0,
      nuSlope: chess?.nuSlope,
    }
  }

  /** Shrunk Test draw rate at a ground, using only Tests already flushed. */
  private venueRate(key: string | null): number {
    const global = this.testSeen.tests === 0 ? 0.2 : (this.testSeen.draws + 1) / (this.testSeen.tests + 4)
    if (!key) return global
    const row = this.venueSeen.get(key) ?? { tests: 0, draws: 0 }
    return (row.draws + 4 * global) / (row.tests + 4)
  }

  private observeTest(row: ContextFitRow): void {
    this.testSeen.tests += 1
    if (row.actual === 'draw') this.testSeen.draws += 1
    if (!row.venueKey) return
    const current = this.venueSeen.get(row.venueKey) ?? { tests: 0, draws: 0 }
    current.tests += 1
    if (row.actual === 'draw') current.draws += 1
    this.venueSeen.set(row.venueKey, current)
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

function createCricket031Cells(grid: Cricket031Grid): CellFit<Cricket031Params> {
  const homeCount = CRICKET_HOME_GRID.length
  const gapCount = grid.gap.length
  const eraCount = grid.era.length
  const venueCount = grid.venue.length
  const p0Count = grid.p0.length
  const inner = p0Count * gapCount * eraCount * venueCount
  const testCells = new Float64Array(homeCount * inner)
  const odiCells = new Float64Array(homeCount)
  const t20Cells = new Float64Array(homeCount)
  let tests = 0
  let odis = 0
  let t20s = 0
  const at = (index: number) => {
    const homeIndex = Math.floor(index / inner)
    let rest = index % inner
    const blockGap = gapCount * eraCount * venueCount
    const p0Index = Math.floor(rest / blockGap)
    rest %= blockGap
    const blockEra = eraCount * venueCount
    const gapIndex = Math.floor(rest / blockEra)
    rest %= blockEra
    const eraIndex = Math.floor(rest / venueCount)
    const venueIndex = rest % venueCount
    return {
      home: CRICKET_HOME_GRID[homeIndex],
      p0: grid.p0[p0Index],
      gapSlope: grid.gap[gapIndex],
      eraSlope: grid.era[eraIndex],
      venueWeight: grid.venue[venueIndex],
    }
  }
  const bestHome = (cells: Float64Array, count: number): number => {
    if (count === 0) return 0
    let best = 0
    for (let index = 1; index < cells.length; index += 1) {
      const better = cells[index] < cells[best] - TIE
      const tied = Math.abs(cells[index] - cells[best]) <= TIE && preferHome(CRICKET_HOME_GRID[index], CRICKET_HOME_GRID[best])
      if (better || tied) best = index
    }
    return CRICKET_HOME_GRID[best]
  }
  return {
    add(row) {
      if (row.format === 'odi' || row.format === 't20') {
        const cells = row.format === 'odi' ? odiCells : t20Cells
        let index = 0
        for (const homeElo of CRICKET_HOME_GRID) {
          cells[index] += lossOf(row, row.home === 'a' ? homeElo : 0, row.home === 'b' ? homeElo : 0, 0)
          index += 1
        }
        if (row.format === 'odi') odis += 1
        else t20s += 1
        return
      }
      if (row.format !== 'test') return
      const year = row.year ?? ERA_ORIGIN
      const venueRate = row.venueRate ?? 0.2
      let index = 0
      for (const homeElo of CRICKET_HOME_GRID) {
        const bonusA = row.home === 'a' ? homeElo : 0
        const bonusB = row.home === 'b' ? homeElo : 0
        const shrunk = shrinkPair(row.ratingA + bonusA, row.ratingB + bonusB, row.rdA, row.rdB)
        for (const p0 of grid.p0) {
          for (const gapSlope of grid.gap) {
            for (const eraSlope of grid.era) {
              for (const venueWeight of grid.venue) {
                const pDraw = testDrawProbability({
                  p0,
                  gapSlope,
                  eraSlope,
                  venueWeight,
                  ratingA: shrunk.a,
                  ratingB: shrunk.b,
                  scale: row.scale,
                  year,
                  venueRate,
                })
                const nu = nuForDrawProbability(shrunk.a, shrunk.b, row.scale, pDraw)
                const probabilities = davidsonProbabilities(shrunk.a, shrunk.b, nu, row.scale)
                const probability =
                  row.actual === 'draw' ? probabilities.draw : row.actual === 'a' ? probabilities.aWin : probabilities.bWin
                testCells[index] += -Math.log(Math.min(1, Math.max(probability, FLOOR)))
                index += 1
              }
            }
          }
        }
      }
      tests += 1
    },
    params() {
      const home = {
        test: 0,
        odi: bestHome(odiCells, odis),
        t20: bestHome(t20Cells, t20s),
      }
      if (tests === 0) return { ...CRICKET_031_DEFAULT, home }
      let best = 0
      for (let index = 1; index < testCells.length; index += 1) {
        const candidate = at(index)
        const chosen = at(best)
        const better = testCells[index] < testCells[best] - TIE
        const tied = Math.abs(testCells[index] - testCells[best]) <= TIE && prefer031(candidate, chosen)
        if (better || tied) best = index
      }
      const picked = at(best)
      return { home: { ...home, test: picked.home }, p0: picked.p0, gapSlope: picked.gapSlope, eraSlope: picked.eraSlope, venueWeight: picked.venueWeight }
    },
    get count() {
      return tests + odis + t20s
    },
  }
}

function preferHome(candidate: number, best: number): boolean {
  const gap = Math.abs(candidate) - Math.abs(best)
  if (gap !== 0) return gap < 0
  return candidate < best
}

function prefer031(
  candidate: { home: number; p0: number; gapSlope: number; eraSlope: number; venueWeight: number },
  best: { home: number; p0: number; gapSlope: number; eraSlope: number; venueWeight: number },
): boolean {
  const homeGap = Math.abs(candidate.home) - Math.abs(best.home)
  if (homeGap !== 0) return homeGap < 0
  if (candidate.gapSlope !== best.gapSlope) return candidate.gapSlope < best.gapSlope
  const eraGap = Math.abs(candidate.eraSlope) - Math.abs(best.eraSlope)
  if (eraGap !== 0) return eraGap < 0
  if (candidate.venueWeight !== best.venueWeight) return candidate.venueWeight < best.venueWeight
  const pGap = Math.abs(candidate.p0 - 0.2) - Math.abs(best.p0 - 0.2)
  if (pGap !== 0) return pGap < 0
  return candidate.p0 < best.p0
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
