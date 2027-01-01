export const INPUT_BLOCKS = [
  'recent_results',
  'live_rating',
  'strength_of_opposition',
  'official_ranking',
  'big_event',
  'consistency',
  'category_specific',
] as const

export type InputBlock = (typeof INPUT_BLOCKS)[number]

export const CONFIG_STATUSES = ['draft', 'approved', 'published', 'retired'] as const
export type ConfigStatus = (typeof CONFIG_STATUSES)[number]

export type ScoringInput = {
  key: string
  label: string
  block: InputBlock
  /** Draft or approved weight. Any positive scale is accepted; weights are rescaled. */
  weight: number
  /** big_event and other blocks can ignore results below this tier (1–5). */
  minTier?: number
}

/** Glicko-2 deviation and volatility. The point rating stays Elo-style so K remains a parameter. */
export type UncertaintyConfig = {
  initialDeviation: number
  minDeviation: number
  maxDeviation: number
  /** Glicko-2 σ. Typical draft start is 0.06. */
  volatility: number
  /** Glicko-2 system constant τ. Constrains how fast σ moves. */
  tau: number
  /** Calendar days in one Glicko rating period. Inactivity adds one period per this many days. */
  ratingPeriodDays: number
}

/** Margin multiplies the Elo step. Missing margins stay at multiplier 1. */
export type MarginConfig = {
  enabled: boolean
  /** How fast the multiplier grows with ln(1 + margin). */
  alpha: number
  /** Hard cap on the multiplier. */
  cap: number
}

export const CRICKET_FORMATS = ['test', 'odi', 't20'] as const
export type CricketFormat = (typeof CRICKET_FORMATS)[number]

export const CRICKET_ROLES = ['batting', 'bowling', 'keeping', 'all-round'] as const
export type CricketRole = (typeof CRICKET_ROLES)[number]

export const CHESS_TIME_CONTROLS = ['classical', 'rapid', 'blitz', 'bullet'] as const
export type ChessTimeControl = (typeof CHESS_TIME_CONTROLS)[number]

export const ADAPTER_KINDS = ['generic', 'snooker', 'darts', 'cricket', 'formula-1', 'chess'] as const
export type AdapterKind = (typeof ADAPTER_KINDS)[number]

export type SportAdapter = {
  kind: AdapterKind
  /** Formula 1 field model. Ignored for other kinds. */
  model?: 'pairwise' | 'plackett-luce'
  formatWeights?: Partial<Record<CricketFormat, number>>
  roleWeights?: Partial<Record<CricketRole, number>>
  timeControlWeights?: Partial<Record<ChessTimeControl, number>>
  /** Davidson draw parameter ν. Zero means no draw. */
  drawNu?: Partial<Record<ChessTimeControl, number>>
}

export type ForecastConfig = {
  /** Multiplies the recent-results weight inside the pre-match blend. 1 leaves the published weight. */
  recentWeightFactor: number
  /**
   * 0.3.0 cricket. A separate Elo track per format, shrunk toward the pooled rating.
   * Absent means the published single rating.
   */
  separateFormatRatings?: boolean
  /** Pseudo-count of the pooled rating in that shrink. Used with separateFormatRatings. */
  formatPriorGames?: number
  /** 0.3.0 cricket. Fit a home Elo offset and a Test Davidson ν on earlier matches. */
  cricketContext?: boolean
  /** 0.3.0 chess. Fit White’s Elo offset and a rating-dependent Davidson ν on earlier games. */
  chessContext?: boolean
  /**
   * 0.3.1 cricket study. Separate home Elo per format, plus a Test draw curve.
   * `level` is a flat draw probability. `gap` lets it fall as the rating gap grows.
   * `venue` adds an era slope and a shrunk venue draw rate. Absent keeps 0.3.0.
   */
  cricketStudy?: 'level' | 'gap' | 'venue'
  /**
   * Live lock engine. Absent or `elo` keeps the published Elo forecast.
   * `glicko-2` locks from the saved Glicko-2 state, with the training-only home
   * or White/draw fit used in the December 2026 held-out study.
   */
  engine?: 'elo' | 'glicko-2'
}

export type ScoringConfig = {
  version: string
  status: ConfigStatus
  windowMonths: number
  decayHalfLifeMonths: number
  minActivity: number
  minRecentActivity: number
  recentActivityMonths: number
  inactiveMonths: number
  /** Share of weight that must be present, otherwise the person is provisional. */
  minCoverage: number
  elo: {
    initial: number
    kFactor: number
    scale: number
  }
  /** Present from method 0.2.0. Absent configs keep the original Elo-only update. */
  uncertainty?: UncertaintyConfig
  marginOfVictory?: MarginConfig
  adapter?: SportAdapter
  forecast?: ForecastConfig
  inputs: ScoringInput[]
  eventTiers: { tier: number; label: string }[]
  notes: string[]
}

export type PersonStatus = 'active' | 'inactive' | 'retired'
export type ResultStatus = 'pending' | 'verified' | 'rejected'
export type MatchOutcome = 'win' | 'loss' | 'draw'

export type EnginePerson = {
  id: string
  status: PersonStatus
}

export type EngineResult = {
  id: string
  personId: string
  opponentId?: string | null
  eventId: string
  /** Calendar date, YYYY-MM-DD. */
  eventDate: string
  /** 1–5, 5 is the strongest tier. */
  eventTier: number
  position?: number | null
  score?: number | null
  outcome?: MatchOutcome | null
  /** 0–100, higher is better. Missing is not zero. */
  officialPercentile?: number | null
  /**
   * Winner's margin in the sport's unit (frames, legs, or contribution points).
   * Stored as a positive magnitude on both rows. Missing is not a close result.
   */
  margin?: number | null
  cricketFormat?: CricketFormat | null
  cricketRole?: CricketRole | null
  timeControl?: ChessTimeControl | null
  status: ResultStatus
  secondSourceUrl?: string | null
}

export type MovementLabel = 'up' | 'down' | 'unchanged' | 'new' | 'unranked'

export type ComponentScore = {
  key: string
  label: string
  raw: number | null
  normalised: number | null
}

export type EngineRow = {
  personId: string
  list: 'ranked' | 'provisional' | 'inactive'
  rank: number | null
  score: number | null
  movement: number | null
  movementLabel: MovementLabel
  resultCount: number
  recentResultCount: number
  coverage: number
  excludedInputs: string[]
  components: ComponentScore[]
  elo: number | null
  /** Glicko-2 rating deviation after inactivity up to `asOf`. Null when the method has no uncertainty block. */
  ratingDeviation: number | null
  /** 95% band, rating − 1.96 RD. */
  ratingLow: number | null
  /** 95% band, rating + 1.96 RD. */
  ratingHigh: number | null
  rankLow: number | null
  rankHigh: number | null
  lastResultDate: string | null
}

export type ScoreInput = {
  config: ScoringConfig
  people: EnginePerson[]
  results: EngineResult[]
  /** Calendar date the ranking is computed as of, YYYY-MM-DD. */
  asOf: string
  /** personId -> previous rank. */
  previousRanks?: Record<string, number>
  /**
   * personId -> current official-rating input (0–100).
   * Used for both sides of a head-to-head row. A result's own officialPercentile
   * is the fallback when this map has no entry.
   */
  officialByPerson?: Record<string, number>
}

export type ScoreOutput = {
  asOf: string
  version: string
  status: ConfigStatus
  ranked: EngineRow[]
  provisional: EngineRow[]
  inactive: EngineRow[]
}
