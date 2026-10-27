export const QUIZ_DIFFICULTIES = ['easy', 'medium', 'hard'] as const

export type QuizDifficulty = (typeof QUIZ_DIFFICULTIES)[number]

export type QuizOrigin = 'ranking' | 'official'

export type GameId = 'higher' | 'order' | 'clue'

export type PlayPerson = {
  personCode: string
  name: string
  slug: string
  nationality: string | null
  rank: number
  score: number | null
  elo: number | null
  movement: number | null
  movementLabel: string
  resultCount: number
  ratingLow: number | null
  ratingHigh: number | null
  isDemo: boolean
}

export type PlayBoard = {
  category: string
  categorySlug: string
  asOf: string
  sourcePath: string
  demo: boolean
  people: PlayPerson[]
}

export type PlayQuestion = {
  id: string
  question: string
  options: string[]
  correctIndex: number
  explanation: string
  sourceUrl: string
  sourceLabel: string
  difficulty: QuizDifficulty
  origin: QuizOrigin
  isDemo: boolean
  categorySlug: string | null
  editorLocked: boolean
}

export type HigherStep = {
  shown: PlayPerson
  hidden: PlayPerson
  shownValue: number
  hiddenValue: number
  answer: 'higher' | 'lower'
}

export type HigherPuzzle = {
  id: string
  date: string
  category: string
  categorySlug: string
  metric: 'rating' | 'rank'
  prompt: string
  demo: boolean
  sourcePath: string
  sourceLabel: string
  steps: HigherStep[]
}

export type OrderPuzzle = {
  id: string
  date: string
  category: string
  categorySlug: string
  metric: 'rating' | 'rank'
  prompt: string
  demo: boolean
  sourcePath: string
  sourceLabel: string
  /** Best first. */
  people: PlayPerson[]
  /** Person codes in the order shown before any moves. */
  display: string[]
}

export type CluePuzzle = {
  id: string
  date: string
  category: string
  categorySlug: string
  clues: string[]
  choices: PlayPerson[]
  answerCode: string
  demo: boolean
  sourcePath: string
  sourceLabel: string
}

export type DailySet = {
  date: string
  higher: HigherPuzzle | null
  order: OrderPuzzle | null
  clue: CluePuzzle | null
}

export type GameStats = {
  lastPlayed: string | null
  streak: number
  bestStreak: number
  played: number
  bestScore: number | null
  lastScore: number | null
  history: { date: string; score: number; grid: string }[]
}

export type DevicePlay = {
  version: 1
  sound: boolean
  games: Record<GameId, GameStats>
  picks: Record<string, string>
}

export type CallOutcome = {
  id: string
  label: string
  probability: number
}

export type CallFixture = {
  id: number
  name: string
  category: string
  categorySlug: string
  startsOn: string
  weekKey: string
  isDemo: boolean
  replay: boolean
  outcomes: CallOutcome[]
  enginePickId: string | null
  enginePickLabel: string | null
  engineProbability: number | null
  actualId: string | null
  actualLabel: string | null
}

export type CallStatus = 'open' | 'waiting' | 'scored'

export type CallRow = {
  fixtureId: number
  status: CallStatus
  yourId: string | null
  youCorrect: boolean | null
  engineCorrect: boolean | null
  sameAsEngine: boolean | null
}

export function isQuizDifficulty(value: string): value is QuizDifficulty {
  return (QUIZ_DIFFICULTIES as readonly string[]).includes(value)
}
