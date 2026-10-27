import { seededRandom, shuffle } from './random'
import type { PlayBoard, PlayPerson, PlayQuestion, QuizDifficulty } from './types'

export function isCitation(value: string): boolean {
  if (value.startsWith('/') && !value.startsWith('//') && !value.includes(' ')) return true
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export function assertQuizShape(question: Pick<PlayQuestion, 'options' | 'correctIndex' | 'explanation' | 'sourceUrl'>): void {
  if (!isCitation(question.sourceUrl)) throw new Error('A source URL is required.')
  if (question.explanation.trim() === '') throw new Error('An explanation is required.')
  if (question.options.length < 2) throw new Error('A question needs at least two options.')
  const labels = question.options.map((option) => option.trim())
  if (labels.some((option) => option === '')) throw new Error('An option is empty.')
  if (new Set(labels.map((option) => option.toLowerCase())).size !== labels.length) {
    throw new Error('Options must be different.')
  }
  if (!Number.isInteger(question.correctIndex) || question.correctIndex < 0 || question.correctIndex >= labels.length) {
    throw new Error('The correct option index does not match the options.')
  }
}

export function asOptionIndex(value: unknown): number {
  if (typeof value === 'number' && Number.isInteger(value)) return value
  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) return Number(value.trim())
  return Number.NaN
}

export function validateStoredQuestion(data: {
  question?: unknown
  options?: unknown
  correctIndex?: unknown
  explanation?: unknown
  sourceUrl?: unknown
}): true | string {
  const options = Array.isArray(data.options)
    ? data.options.map((option) => {
        if (option && typeof option === 'object' && 'label' in option && typeof option.label === 'string') return option.label
        if (typeof option === 'string') return option
        return ''
      })
    : []
  try {
    if (typeof data.question !== 'string' || data.question.trim() === '') throw new Error('A question is required.')
    assertQuizShape({
      options,
      correctIndex: asOptionIndex(data.correctIndex),
      explanation: typeof data.explanation === 'string' ? data.explanation : '',
      sourceUrl: typeof data.sourceUrl === 'string' ? data.sourceUrl : '',
    })
    return true
  } catch (error) {
    return error instanceof Error ? error.message : 'This question is not valid.'
  }
}

function ranked(board: PlayBoard): PlayPerson[] {
  return [...board.people]
    .filter((person) => Number.isInteger(person.rank))
    .sort((left, right) => left.rank - right.rank || left.personCode.localeCompare(right.personCode))
}

function demoSentence(demo: boolean): string {
  return demo ? ' Demonstration. These names are fictional.' : ''
}

function citation(board: PlayBoard): string {
  return `Best on the Planet ${board.category} ranking, ${board.asOf}`
}

function finish(
  partial: Omit<PlayQuestion, 'options' | 'correctIndex' | 'editorLocked'> & { correct: string; distractors: string[] },
): PlayQuestion | null {
  const distractors = partial.distractors.filter(
    (option) => option.trim() !== '' && option.trim().toLowerCase() !== partial.correct.trim().toLowerCase(),
  )
  const unique = [partial.correct, ...new Map(distractors.map((option) => [option.toLowerCase(), option])).values()]
  if (unique.length < 2) return null
  const options = shuffle(unique, seededRandom(partial.id))
  const correctIndex = options.indexOf(partial.correct)
  const question: PlayQuestion = {
    id: partial.id,
    question: partial.question,
    options,
    correctIndex,
    explanation: partial.explanation,
    sourceUrl: partial.sourceUrl,
    sourceLabel: partial.sourceLabel,
    difficulty: partial.difficulty,
    origin: partial.origin,
    isDemo: partial.isDemo,
    categorySlug: partial.categorySlug,
    editorLocked: false,
  }
  try {
    assertQuizShape(question)
  } catch {
    return null
  }
  return question
}

function involved(board: PlayBoard, people: PlayPerson[]): boolean {
  return board.demo || people.some((person) => person.isDemo)
}

function leaderQuestion(board: PlayBoard): PlayQuestion | null {
  const people = ranked(board)
  if (people.length < 2) return null
  const leader = people[0]
  const named = [leader, ...people.slice(1, 4)]
  const demo = involved(board, named)
  return finish({
    id: `ranking:${board.categorySlug}:easy:leader`,
    question: `Who is number 1 in ${board.category} on the ${board.asOf} ranking?`,
    correct: leader.name,
    distractors: people.slice(1, 4).map((person) => person.name),
    explanation: `${leader.name} is number 1 in ${board.category} on the ranking dated ${board.asOf}. Source: ${citation(board)}.${demoSentence(demo)}`,
    sourceUrl: board.sourcePath,
    sourceLabel: citation(board),
    difficulty: 'easy',
    origin: 'ranking',
    isDemo: demo,
    categorySlug: board.categorySlug,
  })
}

function topThreeQuestion(board: PlayBoard): PlayQuestion | null {
  const people = ranked(board)
  if (people.length < 6) return null
  const inside = people[1]
  const outside = people.slice(3, 6)
  const named = [inside, ...outside]
  const demo = involved(board, named)
  return finish({
    id: `ranking:${board.categorySlug}:easy:top-three`,
    question: `Which of these is inside the top 3 in ${board.category} on ${board.asOf}?`,
    correct: inside.name,
    distractors: outside.map((person) => person.name),
    explanation: `${inside.name} is number ${inside.rank} in ${board.category} on ${board.asOf}. The other names are outside the top 3. Source: ${citation(board)}.${demoSentence(demo)}`,
    sourceUrl: board.sourcePath,
    sourceLabel: citation(board),
    difficulty: 'easy',
    origin: 'ranking',
    isDemo: demo,
    categorySlug: board.categorySlug,
  })
}

function higherPlaceQuestion(board: PlayBoard): PlayQuestion | null {
  const people = ranked(board)
  if (people.length < 2) return null
  const better = people[0]
  const worse = people[people.length - 1]
  if (better.rank === worse.rank) return null
  const demo = involved(board, [better, worse])
  return finish({
    id: `ranking:${board.categorySlug}:medium:higher-place`,
    question: `On the ${board.category} ranking dated ${board.asOf}, who is placed higher (closer to number 1)?`,
    correct: better.name,
    distractors: [worse.name],
    explanation: `${better.name} is number ${better.rank}. ${worse.name} is number ${worse.rank}. Source: ${citation(board)}.${demoSentence(demo)}`,
    sourceUrl: board.sourcePath,
    sourceLabel: citation(board),
    difficulty: 'medium',
    origin: 'ranking',
    isDemo: demo,
    categorySlug: board.categorySlug,
  })
}

function formatScore(value: number): string {
  return value.toFixed(2)
}

function formScoreQuestion(board: PlayBoard): PlayQuestion | null {
  const scored = ranked(board).filter((person): person is PlayPerson & { score: number } => person.score != null)
  const ordered = [...scored].sort((left, right) => right.score - left.score || left.personCode.localeCompare(right.personCode))
  if (ordered.length < 2 || ordered[0].score === ordered[ordered.length - 1].score) return null
  const high = ordered[0]
  const low = ordered[ordered.length - 1]
  const demo = involved(board, [high, low])
  return finish({
    id: `ranking:${board.categorySlug}:medium:form-score`,
    question: `Who has the higher form score in ${board.category} on ${board.asOf}?`,
    correct: high.name,
    distractors: [low.name],
    explanation: `${high.name} has a form score of ${formatScore(high.score)}. ${low.name} has ${formatScore(low.score)}. Source: ${citation(board)}.${demoSentence(demo)}`,
    sourceUrl: board.sourcePath,
    sourceLabel: citation(board),
    difficulty: 'medium',
    origin: 'ranking',
    isDemo: demo,
    categorySlug: board.categorySlug,
  })
}

function ratingQuestion(board: PlayBoard): PlayQuestion | null {
  const rated = ranked(board).filter((person): person is PlayPerson & { elo: number } => person.elo != null)
  const ordered = [...rated].sort((left, right) => right.elo - left.elo || left.personCode.localeCompare(right.personCode))
  if (ordered.length < 2 || ordered[0].elo === ordered[ordered.length - 1].elo) return null
  const high = ordered[0]
  const low = ordered[ordered.length - 1]
  const demo = involved(board, [high, low])
  return finish({
    id: `ranking:${board.categorySlug}:hard:rating`,
    question: `Who has the higher form rating in ${board.category} on ${board.asOf}?`,
    correct: high.name,
    distractors: [low.name],
    explanation: `${high.name} has a form rating of ${high.elo}. ${low.name} has ${low.elo}. Source: ${citation(board)}.${demoSentence(demo)}`,
    sourceUrl: board.sourcePath,
    sourceLabel: citation(board),
    difficulty: 'hard',
    origin: 'ranking',
    isDemo: demo,
    categorySlug: board.categorySlug,
  })
}

function resultCountQuestion(board: PlayBoard): PlayQuestion | null {
  const people = ranked(board)
  if (people.length === 0) return null
  const leader = people[0]
  const count = leader.resultCount
  const distractors = [count + 2, count + 5, count + 9].map(String)
  const demo = involved(board, [leader])
  return finish({
    id: `ranking:${board.categorySlug}:hard:result-count`,
    question: `How many results are on the card of the number 1 in ${board.category} on ${board.asOf}?`,
    correct: String(count),
    distractors,
    explanation: `${leader.name} is number 1 and the card lists ${count} result${count === 1 ? '' : 's'}. Source: ${citation(board)}.${demoSentence(demo)}`,
    sourceUrl: board.sourcePath,
    sourceLabel: citation(board),
    difficulty: 'hard',
    origin: 'ranking',
    isDemo: demo,
    categorySlug: board.categorySlug,
  })
}

function movementQuestion(board: PlayBoard): PlayQuestion | null {
  const people = ranked(board)
  const movers = people.filter((person) => person.movement != null && person.movement > 0)
  if (movers.length === 0 || people.length < 2) return null
  const ordered = [...movers].sort((left, right) => (right.movement ?? 0) - (left.movement ?? 0) || left.personCode.localeCompare(right.personCode))
  const best = ordered[0]
  if (ordered.length > 1 && ordered[1].movement === best.movement) return null
  const distractors = people.filter((person) => person.personCode !== best.personCode).slice(0, 3)
  if (distractors.length < 1) return null
  const demo = involved(board, [best, ...distractors])
  const places = best.movement ?? 0
  return finish({
    id: `ranking:${board.categorySlug}:hard:movement`,
    question: `Who gained the most places in ${board.category} since the previous snapshot, on the ${board.asOf} card?`,
    correct: best.name,
    distractors: distractors.map((person) => person.name),
    explanation: `${best.name} moved up ${places} place${places === 1 ? '' : 's'}. Source: ${citation(board)}.${demoSentence(demo)}`,
    sourceUrl: board.sourcePath,
    sourceLabel: citation(board),
    difficulty: 'hard',
    origin: 'ranking',
    isDemo: demo,
    categorySlug: board.categorySlug,
  })
}

/** Questions whose facts are fields on our ranking snapshots. Each one cites that ranking. */
export function buildRankingQuestions(boards: PlayBoard[]): PlayQuestion[] {
  const questions: PlayQuestion[] = []
  const ordered = [...boards].sort((left, right) => left.categorySlug.localeCompare(right.categorySlug))
  for (const board of ordered) {
    const built = [
      leaderQuestion(board),
      topThreeQuestion(board),
      higherPlaceQuestion(board),
      formScoreQuestion(board),
      ratingQuestion(board),
      resultCountQuestion(board),
      movementQuestion(board),
    ]
    for (const question of built) {
      if (question) questions.push(question)
    }
  }
  return questions
}

function methodQuestion(
  partial: Omit<PlayQuestion, 'options' | 'correctIndex' | 'editorLocked' | 'origin' | 'isDemo' | 'categorySlug'> & {
    correct: string
    distractors: string[]
  },
): PlayQuestion {
  const question = finish({
    ...partial,
    origin: 'official',
    isDemo: false,
    categorySlug: null,
  })
  if (!question) throw new Error(`Official question "${partial.id}" is not valid.`)
  return question
}

/** Facts from our own methodology pages. Not athlete results, and not demonstration data. */
export function officialMethodQuestions(): PlayQuestion[] {
  return [
    methodQuestion({
      id: 'method:easy:second-source',
      difficulty: 'easy',
      question: 'Which results count toward the live ranking?',
      correct: 'Verified results inside the rolling window that have a second source',
      distractors: [
        'Every logged result, including pending rows',
        'Career totals from the start of a record',
        'An official tour points table',
      ],
      explanation:
        'Only verified results inside the rolling window count, and only if a second source URL was recorded. Source: Best on the Planet methodology.',
      sourceUrl: '/methodology',
      sourceLabel: 'Best on the Planet methodology',
    }),
    methodQuestion({
      id: 'method:easy:opening-rating',
      difficulty: 'easy',
      question: 'What does the site rating start at when the window opens?',
      correct: '1,500',
      distractors: ['1,000', '2,000', '0'],
      explanation:
        'Head-to-head wins move an Elo-style site rating. It starts at 1,500 at the opening of the window. It is not a career rating. Source: Best on the Planet methodology.',
      sourceUrl: '/methodology',
      sourceLabel: 'Best on the Planet methodology',
    }),
    methodQuestion({
      id: 'method:medium:half-life',
      difficulty: 'medium',
      question: 'At one half-life, how much does a result weigh compared with a result from today?',
      correct: 'Half as much',
      distractors: ['The same', 'Nothing', 'Twice as much'],
      explanation:
        'A result loses weight smoothly. At one half-life it weighs half as much as a result from today. Source: Best on the Planet methodology.',
      sourceUrl: '/methodology',
      sourceLabel: 'Best on the Planet methodology',
    }),
    methodQuestion({
      id: 'method:medium:missing-input',
      difficulty: 'medium',
      question: 'What happens when an input has no verified figure?',
      correct: 'It is left out and the other weights are rescaled',
      distractors: ['It is treated as zero', 'The player is removed from the list', 'The ranking is left unpublished'],
      explanation:
        'If an input has no verified figure, it is left out and the other weights are rescaled. Missing is never zero. Source: Best on the Planet methodology.',
      sourceUrl: '/methodology',
      sourceLabel: 'Best on the Planet methodology',
    }),
    methodQuestion({
      id: 'method:hard:deviation',
      difficulty: 'hard',
      question: 'In the forecast draft, what does the Glicko-2 rating deviation start at?',
      correct: '350',
      distractors: ['150', '500', '100'],
      explanation:
        'Deviation starts at 350, volatility at 0.06, system constant τ at 0.5, and a rating period is 7 days. Source: Best on the Planet forecasting note.',
      sourceUrl: '/methodology/forecasting',
      sourceLabel: 'Best on the Planet forecasting note',
    }),
    methodQuestion({
      id: 'method:hard:retune',
      difficulty: 'hard',
      question: 'When does a retune store a new forecast model version?',
      correct: 'Held-out log loss is lower by at least 0.01 on at least two events',
      distractors: [
        'Any lower log loss on the training prefix',
        'After every verified result',
        'When the ranking methodology version changes',
      ],
      explanation:
        'A new prediction-model version is stored only when the candidate held-out log loss is lower by at least 0.01 and the held-out set has at least two events. A locked prediction is not altered. Source: Best on the Planet forecasting note.',
      sourceUrl: '/methodology/forecasting',
      sourceLabel: 'Best on the Planet forecasting note',
    }),
  ]
}

export function assembleQuizSet(ranking: PlayQuestion[], official: PlayQuestion[], limit = 8): PlayQuestion[] {
  const officialSorted = [...official].sort((left, right) => left.id.localeCompare(right.id))
  const rankingSorted = [...ranking].sort((left, right) => left.id.localeCompare(right.id))
  const officialTake = officialSorted.slice(0, Math.min(2, officialSorted.length))
  const chosen = new Set(officialTake.map((question) => question.id))
  const room = Math.max(0, limit - officialTake.length)
  const rankingTake = rankingSorted.filter((question) => !chosen.has(question.id)).slice(0, room)
  return [...rankingTake, ...officialTake].sort((left, right) => left.id.localeCompare(right.id))
}

export function scoreAnswers(questions: { correctIndex: number }[], answers: (number | null)[]): { correct: number; total: number } {
  let correct = 0
  questions.forEach((question, index) => {
    if (answers[index] === question.correctIndex) correct += 1
  })
  return { correct, total: questions.length }
}

export function questionsForDifficulty(questions: PlayQuestion[], difficulty: QuizDifficulty): PlayQuestion[] {
  return questions.filter((question) => question.difficulty === difficulty)
}
