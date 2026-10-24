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
}

export type ScoreOutput = {
  asOf: string
  version: string
  status: ConfigStatus
  ranked: EngineRow[]
  provisional: EngineRow[]
  inactive: EngineRow[]
}
