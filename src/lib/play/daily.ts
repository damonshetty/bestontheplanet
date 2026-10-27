import { seededRandom, shuffle } from './random'
import type { CluePuzzle, DailySet, HigherPuzzle, HigherStep, OrderPuzzle, PlayBoard, PlayPerson } from './types'

function ranked(board: PlayBoard): PlayPerson[] {
  return [...board.people]
    .filter((person) => Number.isInteger(person.rank))
    .sort((left, right) => left.rank - right.rank || left.personCode.localeCompare(right.personCode))
}

function sourceLabel(board: PlayBoard): string {
  if (board.categorySlug === 'all-sports') return `Best on the Planet rankings, ${board.asOf}`
  return `Best on the Planet ${board.category} ranking, ${board.asOf}`
}

function pickBoard(boards: PlayBoard[], date: string, salt: string, minimum: number): PlayBoard | null {
  const ready = [...boards]
    .filter((board) => ranked(board).length >= minimum)
    .sort((left, right) => left.categorySlug.localeCompare(right.categorySlug))
  if (ready.length === 0) return null
  const random = seededRandom(`${date}:${salt}:board`)
  return ready[Math.floor(random() * ready.length)] ?? null
}

function metricValue(person: PlayPerson, metric: 'rating' | 'rank'): number | null {
  if (metric === 'rating') return person.elo
  return person.rank
}

function isHigher(metric: 'rating' | 'rank', next: number, current: number): boolean {
  if (metric === 'rating') return next > current
  return next < current
}

function buildChain(people: PlayPerson[], metric: 'rating' | 'rank', random: () => number): { steps: HigherStep[]; used: PlayPerson[] } | null {
  const usable = people.filter((person) => metricValue(person, metric) != null)
  const chain: PlayPerson[] = []
  for (const person of shuffle(usable, random)) {
    const value = metricValue(person, metric)
    const previous = chain[chain.length - 1]
    if (value == null) continue
    if (previous && metricValue(previous, metric) === value) continue
    chain.push(person)
    if (chain.length === 7) break
  }
  if (chain.length < 5) return null
  const steps: HigherStep[] = []
  for (let index = 0; index < chain.length - 1; index += 1) {
    const shown = chain[index]
    const hidden = chain[index + 1]
    const shownValue = metricValue(shown, metric)
    const hiddenValue = metricValue(hidden, metric)
    if (shownValue == null || hiddenValue == null || shownValue === hiddenValue) continue
    steps.push({
      shown,
      hidden,
      shownValue,
      hiddenValue,
      answer: isHigher(metric, hiddenValue, shownValue) ? 'higher' : 'lower',
    })
  }
  if (steps.length < 4) return null
  return { steps, used: chain }
}

function buildHigher(board: PlayBoard, date: string): HigherPuzzle | null {
  const people = ranked(board)
  const rated = people.filter((person) => person.elo != null).length
  const preferRating =
    board.categorySlug === 'all-sports' ||
    (seededRandom(`${date}:higher-metric:${board.categorySlug}`)() < 0.5 && rated >= 5)
  const order: ('rating' | 'rank')[] = preferRating ? ['rating', 'rank'] : ['rank', 'rating']
  let built: { steps: HigherStep[]; used: PlayPerson[] } | null = null
  let metric: 'rating' | 'rank' = order[0]
  for (const candidate of order) {
    built = buildChain(people, candidate, seededRandom(`${date}:higher:${board.categorySlug}:${candidate}`))
    if (built) {
      metric = candidate
      break
    }
  }
  if (!built) return null
  const prompt =
    metric === 'rating'
      ? 'Does the next player have a higher or lower rating?'
      : 'Is the next player higher or lower on the list? Higher means closer to number 1.'
  return {
    id: `higher:${date}:${board.categorySlug}`,
    date,
    category: board.category,
    categorySlug: board.categorySlug,
    metric,
    prompt,
    demo: board.demo || built.used.some((person) => person.isDemo),
    sourcePath: board.sourcePath,
    sourceLabel: sourceLabel(board),
    steps: built.steps,
  }
}

function sortForMetric(people: PlayPerson[], metric: 'rating' | 'rank'): PlayPerson[] | null {
  if (metric === 'rank') {
    if (new Set(people.map((person) => person.rank)).size !== people.length) return null
    return [...people].sort((left, right) => left.rank - right.rank)
  }
  if (people.some((person) => person.elo == null)) return null
  if (new Set(people.map((person) => person.elo)).size !== people.length) return null
  return [...people].sort((left, right) => (right.elo ?? 0) - (left.elo ?? 0))
}

function buildOrder(board: PlayBoard, date: string): OrderPuzzle | null {
  const people = ranked(board)
  if (people.length < 5) return null
  const random = seededRandom(`${date}:order:${board.categorySlug}`)
  const shuffled = shuffle(people, random)
  let chosen: PlayPerson[] | null = null
  let metric: 'rating' | 'rank' = 'rank'
  for (let start = 0; start + 5 <= shuffled.length; start += 1) {
    const slice = shuffled.slice(start, start + 5)
    const byRank = sortForMetric(slice, 'rank')
    if (byRank) {
      chosen = byRank
      metric = 'rank'
      break
    }
    const byRating = sortForMetric(slice, 'rating')
    if (byRating) {
      chosen = byRating
      metric = 'rating'
      break
    }
  }
  if (!chosen) return null
  const display = shuffle(chosen, seededRandom(`${date}:order-display:${board.categorySlug}`)).map((person) => person.personCode)
  const prompt =
    metric === 'rank'
      ? 'Put these five in order, with the best (closest to number 1) first.'
      : 'Put these five in order of rating, highest first.'
  return {
    id: `order:${date}:${board.categorySlug}`,
    date,
    category: board.category,
    categorySlug: board.categorySlug,
    metric,
    prompt,
    demo: board.demo || chosen.some((person) => person.isDemo),
    sourcePath: board.sourcePath,
    sourceLabel: sourceLabel(board),
    people: chosen,
    display,
  }
}

export function orderErrors(trueOrder: string[], submitted: string[]): number[] {
  return trueOrder.map((code, trueIndex) => {
    const submittedIndex = submitted.indexOf(code)
    if (submittedIndex < 0) return trueOrder.length
    return Math.abs(submittedIndex - trueIndex)
  })
}

export function orderScore(errors: number[]): number {
  return errors.reduce((sum, error) => sum + error, 0)
}

function mentions(clue: string, person: PlayPerson): boolean {
  const haystack = clue.toLowerCase()
  const needles = [person.name, person.slug.replace(/-/g, ' '), person.personCode]
    .map((value) => value.toLowerCase().trim())
    .filter((value) => value.length >= 3)
  return needles.some((needle) => haystack.includes(needle))
}

function cluePool(board: PlayBoard, leader: PlayPerson): string[] {
  const pool: string[] = []
  if (leader.nationality) pool.push(`Nationality: ${leader.nationality}.`)
  if (leader.score != null) pool.push(`Current-form score on ${board.asOf}: ${leader.score.toFixed(2)}.`)
  if (leader.movementLabel === 'new') pool.push('They were not in the previous ranking.')
  if (leader.movementLabel === 'unchanged') pool.push('Their place is the same as in the previous ranking.')
  if (leader.movementLabel === 'up' && leader.movement != null) {
    pool.push(`They have moved up ${leader.movement} place${leader.movement === 1 ? '' : 's'} since the previous ranking.`)
  }
  if (leader.movementLabel === 'down' && leader.movement != null) {
    const places = Math.abs(leader.movement)
    pool.push(`They have moved down ${places} place${places === 1 ? '' : 's'} since the previous ranking.`)
  }
  if (leader.elo != null) pool.push(`Head-to-head rating: ${Math.round(leader.elo)}. A higher number is better.`)
  pool.push(`Results listed: ${leader.resultCount}.`)
  if (leader.ratingLow != null && leader.ratingHigh != null) {
    pool.push(`Likely rating range: ${Math.round(leader.ratingLow)} to ${Math.round(leader.ratingHigh)}.`)
  }
  return pool.filter((clue) => !mentions(clue, leader))
}

function buildClue(board: PlayBoard, date: string): CluePuzzle | null {
  const people = ranked(board)
  if (people.length < 3) return null
  const leader = people.find((person) => person.rank === 1) ?? people[0]
  const random = seededRandom(`${date}:clue:${board.categorySlug}`)
  const decoys = shuffle(
    people.filter((person) => person.personCode !== leader.personCode),
    random,
  ).slice(0, 2)
  if (decoys.length < 2) return null
  const clues = shuffle(cluePool(board, leader), random).slice(0, 3)
  if (clues.length < 3) return null
  if (clues.some((clue) => mentions(clue, leader))) return null
  const choices = shuffle([leader, ...decoys], seededRandom(`${date}:clue-choices:${board.categorySlug}`))
  return {
    id: `clue:${date}:${board.categorySlug}`,
    date,
    category: board.category,
    categorySlug: board.categorySlug,
    clues,
    choices,
    answerCode: leader.personCode,
    demo: board.demo || [leader, ...decoys].some((person) => person.isDemo),
    sourcePath: board.sourcePath,
    sourceLabel: sourceLabel(board),
  }
}

/** One list, when no single sport has five ranked people. Order then uses form rating, which can differ across sports. */
export function combinedBoard(boards: PlayBoard[]): PlayBoard | null {
  if (boards.length === 0) return null
  const asOf = [...boards].sort((left, right) => right.asOf.localeCompare(left.asOf))[0].asOf
  const people = boards
    .filter((board) => board.asOf === asOf)
    .flatMap((board) =>
      ranked(board).map((person) => ({
        ...person,
        personCode: `${board.categorySlug}:${person.personCode}`,
        name: `${person.name} (${board.category})`,
      })),
    )
  if (people.length < 5) return null
  return {
    category: 'All sports',
    categorySlug: 'all-sports',
    asOf,
    sourcePath: '/',
    demo: boards.some((board) => board.demo) || people.some((person) => person.isDemo),
    people,
  }
}

export function buildDaily(boards: PlayBoard[], date: string): DailySet {
  const pooled = combinedBoard(boards)
  const higherBoard = pickBoard(boards, date, 'higher', 5) ?? pooled
  const orderBoard = pickBoard(boards, date, 'order', 5) ?? pooled
  const clueBoard = pickBoard(boards, date, 'clue', 3)
  return {
    date,
    higher: higherBoard ? buildHigher(higherBoard, date) : null,
    order: orderBoard ? buildOrder(orderBoard, date) : null,
    clue: clueBoard ? buildClue(clueBoard, date) : null,
  }
}
