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
    question: `Who is number 1 in ${board.category} in the ranking dated ${board.asOf}?`,
    correct: leader.name,
    distractors: people.slice(1, 4).map((person) => person.name),
    explanation: `${leader.name} is number 1 in ${board.category} in the ranking dated ${board.asOf}. Source: ${citation(board)}.${demoSentence(demo)}`,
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
    question: `Which of these names is in the top 3 in ${board.category} on ${board.asOf}?`,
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
    question: `On the ${board.category} ranking dated ${board.asOf}, who is higher on the list?`,
    correct: better.name,
    distractors: [worse.name],
    explanation: `${better.name} is number ${better.rank}, closer to the top. ${worse.name} is number ${worse.rank}. Source: ${citation(board)}.${demoSentence(demo)}`,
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
    question: `Who has the higher current-form score in ${board.category} on ${board.asOf}?`,
    correct: high.name,
    distractors: [low.name],
    explanation: `${high.name}'s current-form score is ${formatScore(high.score)}. ${low.name}'s is ${formatScore(low.score)}. A higher score is better recent form. Source: ${citation(board)}.${demoSentence(demo)}`,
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
    question: `Who has the higher head-to-head rating in ${board.category} on ${board.asOf}?`,
    correct: high.name,
    distractors: [low.name],
    explanation: `${high.name}'s head-to-head rating is ${high.elo}. ${low.name}'s is ${low.elo}. A higher number is better. Source: ${citation(board)}.${demoSentence(demo)}`,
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
    question: `How many results are listed for the number 1 in ${board.category} on ${board.asOf}?`,
    correct: String(count),
    distractors,
    explanation: `${leader.name} is number 1, and ${count} result${count === 1 ? ' is' : 's are'} listed. Source: ${citation(board)}.${demoSentence(demo)}`,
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
    question: `Who moved up the most places in ${board.category} between the previous ranking and the one dated ${board.asOf}?`,
    correct: best.name,
    distractors: distractors.map((person) => person.name),
    explanation: `${best.name} moved up ${places} place${places === 1 ? '' : 's'} since the previous ranking. Source: ${citation(board)}.${demoSentence(demo)}`,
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
      question: 'Which results count in the live ranking?',
      correct: 'Verified results from the recent period we score, and only if a second source was recorded',
      distractors: [
        'Every result that has been logged, including ones still waiting to be checked',
        'Career totals, going back to the start of the record',
        'An official tour points table',
      ],
      explanation:
        'Only verified results from the recent period we score count, and only if a second source was recorded. Source: Best on the Planet methodology.',
      sourceUrl: '/methodology',
      sourceLabel: 'Best on the Planet methodology',
    }),
    methodQuestion({
      id: 'method:easy:opening-rating',
      difficulty: 'easy',
      question: 'What rating does every player start on when they first enter our rankings?',
      correct: '1,500',
      distractors: ['1,000', '2,000', '0'],
      explanation:
        'Wins against other players move a rating in the style of Elo. It starts at 1,500 when a player first enters the rankings. It is not a career rating. Source: Best on the Planet methodology.',
      sourceUrl: '/methodology',
      sourceLabel: 'Best on the Planet methodology',
    }),
    methodQuestion({
      id: 'method:medium:half-life',
      difficulty: 'medium',
      question:
        'Older results count for less. After one half-life (halfway through the period we look at), how much does a result count compared with one from today?',
      correct: 'Half as much',
      distractors: ['The same', 'Nothing', 'Twice as much'],
      explanation:
        'A result fades smoothly as it gets older. At one half-life, halfway through the period we score, it counts half as much as a result from today. Source: Best on the Planet methodology.',
      sourceUrl: '/methodology',
      sourceLabel: 'Best on the Planet methodology',
    }),
    methodQuestion({
      id: 'method:medium:missing-input',
      difficulty: 'medium',
      question: 'What happens when one part of the score has no verified number?',
      correct: 'That part is left out, and the other parts are scaled so they still make a full score',
      distractors: ['It is counted as zero', 'The player is taken off the list', 'The ranking is not published'],
      explanation:
        'If one part of the score has no verified figure, it is left out and the other parts are scaled to fill the gap. A missing number is never treated as zero. Source: Best on the Planet methodology.',
      sourceUrl: '/methodology',
      sourceLabel: 'Best on the Planet methodology',
    }),
    methodQuestion({
      id: 'method:hard:deviation',
      difficulty: 'hard',
      question:
        'Forecasts also say how sure we are of a rating. What does that uncertainty start at? (In the draft this is the Glicko-2 rating deviation.)',
      correct: '350',
      distractors: ['150', '500', '100'],
      explanation:
        'That uncertainty starts at 350. How fast the uncertainty itself can change (volatility) starts at 0.06, the fixed setting τ starts at 0.5, and each rating period lasts 7 days. Source: Best on the Planet forecasting note.',
      sourceUrl: '/methodology/forecasting',
      sourceLabel: 'Best on the Planet forecasting note',
    }),
    methodQuestion({
      id: 'method:hard:retune',
      difficulty: 'hard',
      question: 'When do we save a new version of the forecast?',
      correct:
        'On events we held back, the forecast is less surprised (log loss lower by at least 0.01), and there are at least two of those events',
      distractors: [
        'Any time it is less surprised by the events used to choose the version',
        'After every verified result',
        'When the ranking method version changes',
      ],
      explanation:
        'A new forecast version is saved only when log loss (how surprised the forecast was by what happened; lower is better) on the events held back is lower by at least 0.01, and that held-back set has at least two events. A forecast that is already locked is left unchanged. Source: Best on the Planet forecasting note.',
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
