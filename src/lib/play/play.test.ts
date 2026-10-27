import { describe, expect, it } from 'vitest'

import { addDays, callWindow, inCallWindow, isoWeekKey, ukDateISO, ukWeekRange } from './clock'
import { PLAY_COPY, hasBettingLanguage } from './copy'
import { buildDaily, orderErrors, orderScore } from './daily'
import { engineFavourite, scoreCall, summariseCalls } from './picks'
import { assembleQuizSet, assertQuizShape, buildRankingQuestions, officialMethodQuestions, scoreAnswers, validateStoredQuestion } from './quiz'
import { seededRandom, shuffle } from './random'
import { clueShare, higherShare, orderShare, quizShare, SHARE_TITLES } from './share'
import { emptyDevice, emptyGameStats, parseDevice, recordResult } from './stats'
import type { CallFixture, PlayBoard, PlayPerson } from './types'

function person(rank: number, overrides: Partial<PlayPerson> = {}): PlayPerson {
  return {
    personCode: `P${rank}`,
    name: `Demo Player ${rank}`,
    slug: `demo-player-${rank}`,
    nationality: rank === 1 ? 'England' : 'Scotland',
    rank,
    score: 80 - rank,
    elo: 1700 - rank * 15,
    movement: rank === 1 ? 2 : rank === 2 ? 1 : 0,
    movementLabel: rank === 1 || rank === 2 ? 'up' : 'unchanged',
    resultCount: 3 + rank,
    ratingLow: 1500,
    ratingHigh: 1750,
    isDemo: true,
    ...overrides,
  }
}

function board(slug: string, overrides: Partial<PlayBoard> = {}): PlayBoard {
  return {
    category: slug === 'snooker' ? 'Snooker' : 'Chess',
    categorySlug: slug,
    asOf: '2026-10-24',
    sourcePath: `/${slug}`,
    demo: true,
    people: [1, 2, 3, 4, 5, 6, 7, 8].map((rank) => person(rank)),
    ...overrides,
  }
}

function clean(text: string): void {
  expect(hasBettingLanguage(text)).toBe(false)
}

describe('UK clock', () => {
  it('uses Europe/London, including British Summer Time', () => {
    expect(ukDateISO(new Date('2026-07-15T22:30:00Z'))).toBe('2026-07-15')
    expect(ukDateISO(new Date('2026-07-15T23:30:00Z'))).toBe('2026-07-16')
    expect(ukDateISO(new Date('2026-12-15T23:30:00Z'))).toBe('2026-12-15')
    expect(ukDateISO(new Date('2026-10-24T23:30:00Z'))).toBe('2026-10-25')
  })

  it('numbers ISO weeks from the Thursday and spans Monday to Sunday', () => {
    expect(isoWeekKey('2025-12-29')).toBe('2026-W01')
    expect(isoWeekKey('2026-01-01')).toBe('2026-W01')
    expect(isoWeekKey('2026-10-26')).toBe('2026-W44')
    expect(isoWeekKey('2026-10-27')).toBe('2026-W44')
    expect(ukWeekRange('2026-10-27')).toEqual({ key: '2026-W44', start: '2026-10-26', end: '2026-11-01' })
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('keeps the demo fixtures inside the call window for 27 October 2026', () => {
    const window = callWindow('2026-10-27')
    expect(window).toEqual({ from: '2026-10-19', to: '2026-11-15' })
    for (const date of ['2026-11-02', '2026-11-05', '2026-11-06', '2026-11-08', '2026-11-09']) {
      expect(inCallWindow(date, '2026-10-27')).toBe(true)
    }
    expect(inCallWindow('2026-06-01', '2026-10-27')).toBe(false)
  })
})

describe('quizzes', () => {
  it('builds cited ranking questions and labels demonstration names', () => {
    const questions = buildRankingQuestions([board('snooker')])
    expect(questions.length).toBeGreaterThanOrEqual(6)
    for (const question of questions) {
      assertQuizShape(question)
      expect(question.isDemo).toBe(true)
      expect(question.origin).toBe('ranking')
      expect(question.sourceUrl).toBe('/snooker')
      expect(question.sourceLabel).toContain('2026-10-24')
      expect(question.explanation.toLowerCase()).toContain('demonstration')
      expect(question.options[question.correctIndex]?.length).toBeGreaterThan(0)
      clean(question.question)
      clean(question.explanation)
    }
    const leader = questions.find((question) => question.id === 'ranking:snooker:easy:leader')
    expect(leader?.options[leader.correctIndex]).toBe('Demo Player 1')
  })

  it('does not mark a real snapshot as demonstration', () => {
    const questions = buildRankingQuestions([
      board('chess', {
        demo: false,
        people: [1, 2, 3, 4, 5, 6].map((rank) => person(rank, { isDemo: false, name: `Player ${rank}` })),
      }),
    ])
    expect(questions.every((question) => question.isDemo === false)).toBe(true)
    expect(questions.every((question) => question.explanation.toLowerCase().includes('demonstration'))).toBe(false)
  })

  it('marks a question when any named person is demonstration data', () => {
    const questions = buildRankingQuestions([
      board('snooker', {
        demo: false,
        people: [1, 2, 3, 4, 5, 6].map((rank) => person(rank, { isDemo: rank === 2 })),
      }),
    ])
    const leader = questions.find((question) => question.id === 'ranking:snooker:easy:leader')
    expect(leader?.isDemo).toBe(true)
  })

  it('keeps official method questions separate from demonstration data', () => {
    const official = officialMethodQuestions()
    expect(official).toHaveLength(6)
    const byId = new Map(official.map((question) => [question.id, question]))
    expect(byId.get('method:easy:opening-rating')).toMatchObject({
      question: 'What rating does every player start on when they first enter our rankings?',
      sourceUrl: '/methodology',
      sourceLabel: 'Best on the Planet methodology',
    })
    expect(byId.get('method:easy:opening-rating')?.options).toEqual(expect.arrayContaining(['1,500', '1,000', '2,000', '0']))
    expect(byId.get('method:easy:opening-rating')?.explanation).toContain('1,500')
    expect(byId.get('method:easy:second-source')?.sourceUrl).toBe('/methodology')
    expect(byId.get('method:easy:second-source')?.explanation).toContain('second source')
    expect(byId.get('method:medium:half-life')?.explanation).toContain('half as much')
    expect(byId.get('method:medium:half-life')?.explanation.toLowerCase()).toContain('halfway')
    expect(byId.get('method:medium:missing-input')?.explanation.toLowerCase()).toContain('never treated as zero')
    expect(byId.get('method:hard:deviation')).toMatchObject({ sourceUrl: '/methodology/forecasting' })
    expect(byId.get('method:hard:deviation')?.explanation).toContain('350')
    expect(byId.get('method:hard:deviation')?.explanation).toContain('0.06')
    expect(byId.get('method:hard:deviation')?.explanation).toContain('7 days')
    expect(byId.get('method:hard:retune')?.explanation).toContain('0.01')
    expect(byId.get('method:hard:retune')?.explanation).toContain('at least two events')
    expect(byId.get('method:hard:retune')?.explanation.toLowerCase()).toContain('locked')
    for (const question of official) {
      assertQuizShape(question)
      expect(question.isDemo).toBe(false)
      expect(question.origin).toBe('official')
      expect(question.sourceUrl.startsWith('/methodology')).toBe(true)
      const text = `${question.question} ${question.explanation} ${question.options.join(' ')}`
      expect(text).not.toMatch(/\bwindow\b/i)
      expect(text).not.toMatch(/\bsnapshot\b/i)
      clean(text)
    }
    const set = assembleQuizSet(
      buildRankingQuestions([board('snooker'), board('chess')]).filter((question) => question.difficulty === 'easy'),
      official.filter((question) => question.difficulty === 'easy'),
    )
    expect(set.length).toBeLessThanOrEqual(8)
    expect(set.filter((question) => question.origin === 'official')).toHaveLength(2)
    expect(set.some((question) => question.origin === 'ranking')).toBe(true)
  })

  it('scores only chosen correct indexes and rejects a bad stored question', () => {
    expect(scoreAnswers([{ correctIndex: 1 }, { correctIndex: 0 }], [1, 2])).toEqual({ correct: 1, total: 2 })
    expect(validateStoredQuestion({ question: '', options: [{ label: 'A' }], correctIndex: 0, explanation: 'Because.', sourceUrl: '/snooker' })).toMatch(/question is required|at least two/)
    expect(validateStoredQuestion({
      question: 'Who?',
      options: [{ label: 'A' }, { label: 'A' }],
      correctIndex: 0,
      explanation: 'Because.',
      sourceUrl: '/snooker',
    })).toMatch(/different/)
    expect(validateStoredQuestion({
      question: 'Who?',
      options: [{ label: 'A' }, { label: 'B' }],
      correctIndex: 3,
      explanation: 'Because.',
      sourceUrl: 'notaurl',
    })).toMatch(/source|index/)
    const valid = validateStoredQuestion({
      question: 'Who?',
      options: [{ label: 'A' }, { label: 'B' }],
      correctIndex: '1',
      explanation: 'Because.',
      sourceUrl: 'https://example.com/demo/source',
    })
    expect(valid).toBe(true)
  })
})

describe('daily puzzles', () => {
  const boards = [board('snooker'), board('chess', { people: [1, 2, 3, 4, 5, 6, 7, 8].map((rank) => person(rank, { personCode: `C${rank}`, name: `Chess ${rank}`, elo: null })) })]

  it('is the same puzzle for one UK date and a different chain the next day', () => {
    const first = buildDaily(boards, '2026-10-27')
    const again = buildDaily(boards, '2026-10-27')
    const next = buildDaily(boards, '2026-10-28')
    expect(JSON.stringify(first)).toBe(JSON.stringify(again))
    expect(first.higher?.steps.map((step) => step.hidden.personCode).join(',')).not.toBe(
      next.higher?.steps.map((step) => step.hidden.personCode).join(','),
    )
  })

  it('answers higher or lower from the hidden value, and rank higher means a better place', () => {
    const rankOnly = [board('snooker', { people: [1, 2, 3, 4, 5, 6].map((rank) => person(rank, { elo: null })) })]
    const puzzle = buildDaily(rankOnly, '2026-10-27').higher
    expect(puzzle?.metric).toBe('rank')
    for (const step of puzzle?.steps ?? []) {
      const better = step.hiddenValue < step.shownValue
      expect(step.answer).toBe(better ? 'higher' : 'lower')
      expect(step.shownValue).not.toBe(step.hiddenValue)
    }
  })

  it('scores order by how far each name is from its slot', () => {
    expect(orderErrors(['a', 'b', 'c', 'd', 'e'], ['a', 'b', 'c', 'd', 'e'])).toEqual([0, 0, 0, 0, 0])
    expect(orderScore(orderErrors(['a', 'b', 'c', 'd', 'e'], ['e', 'd', 'c', 'b', 'a']))).toBe(12)
    const puzzle = buildDaily([board('snooker')], '2026-11-01').order
    expect(puzzle?.people).toHaveLength(5)
    expect(new Set(puzzle?.display).size).toBe(5)
    const names = (puzzle?.people ?? []).map((item) => item.name).join(' ')
    const share = orderShare('1 Nov 2026', [0, 1, 2, 3, 4], 'https://bestontheplanet.org/games/order-five')
    expect(share).toContain('🟩🟨🟧🟥🟥')
    expect(share).not.toContain('Demo Player')
    expect(names.length).toBeGreaterThan(0)
    clean(share)
  })

  it('gives three clues that do not contain the number 1 name', () => {
    for (const date of ['2026-10-27', '2026-10-28', '2026-11-02', '2026-12-01']) {
      const puzzle = buildDaily(boards, date).clue
      expect(puzzle?.clues).toHaveLength(3)
      expect(puzzle?.choices).toHaveLength(3)
      const answer = puzzle?.choices.find((choice) => choice.personCode === puzzle.answerCode)
      expect(answer).toBeTruthy()
      const blob = puzzle?.clues.join(' ').toLowerCase() ?? ''
      expect(blob.includes((answer?.name ?? 'missing').toLowerCase())).toBe(false)
      expect(blob).not.toMatch(/snapshot|on the card/)
      const share = clueShare('27 Oct 2026', true, 'https://bestontheplanet.org/games/whos-number-one')
      expect(share).not.toContain(answer?.name ?? 'missing')
      clean(share)
    }
  })

  it('pools sports when no single ranking has five people', () => {
    const small = ['snooker', 'darts', 'cricket', 'formula-1', 'chess'].map((slug, sportIndex) =>
      board(slug, {
        people: [1, 2, 3].map((rank) =>
          person(rank, {
            personCode: `${slug}-${rank}`,
            name: `${slug} ${rank}`,
            elo: 1400 + sportIndex * 30 + rank,
            score: 40 + sportIndex * 10 + rank,
          }),
        ),
      }),
    )
    const daily = buildDaily(small, '2026-10-27')
    expect(daily.higher?.steps.length).toBeGreaterThanOrEqual(4)
    expect(daily.higher?.categorySlug).toBe('all-sports')
    expect(daily.higher?.metric).toBe('rating')
    expect(daily.higher?.sourceLabel).toBe('Best on the Planet rankings, 2026-10-24')
    expect(daily.order?.people).toHaveLength(5)
    expect(daily.clue?.choices).toHaveLength(3)
    expect(daily.clue?.categorySlug).not.toBe('all-sports')
    const leader = buildRankingQuestions([small[0]]).find((question) => question.id.endsWith(':easy:leader'))
    expect(leader?.options[leader.correctIndex]).toBe('snooker 1')
  })

  it('shares a higher or lower grid without names', () => {
    const text = higherShare('27 Oct 2026', [true, false, true], 'https://bestontheplanet.org/games/higher-or-lower')
    expect(text).toContain('🟩🟥🟩')
    expect(text).toContain('2/3')
    expect(text).toContain(SHARE_TITLES.higher)
    expect(text).not.toContain('Demo')
    clean(text)
    clean(quizShare('Easy', '27 Oct 2026', [true, true], 'https://bestontheplanet.org/quizzes/easy'))
  })
})

describe('device stats', () => {
  it('keeps sound off unless the saved value is exactly true', () => {
    expect(emptyDevice().sound).toBe(false)
    expect(parseDevice(null).sound).toBe(false)
    expect(parseDevice({ sound: 'yes' }).sound).toBe(false)
    expect(parseDevice({ sound: true }).sound).toBe(true)
  })

  it('counts a streak only on consecutive UK dates and ignores a second finish the same day', () => {
    let stats = emptyGameStats()
    stats = recordResult(stats, { date: '2026-10-31', score: 4, grid: '🟩', better: 'higher' })
    stats = recordResult(stats, { date: '2026-10-31', score: 9, grid: '🟩🟩', better: 'higher' })
    expect(stats).toMatchObject({ streak: 1, played: 1, lastScore: 4, bestScore: 4 })
    stats = recordResult(stats, { date: '2026-11-01', score: 6, grid: '🟩', better: 'higher' })
    expect(stats.streak).toBe(2)
    expect(stats.bestStreak).toBe(2)
    stats = recordResult(stats, { date: '2026-11-03', score: 1, grid: '🟥', better: 'higher' })
    expect(stats.streak).toBe(1)
    expect(stats.bestStreak).toBe(2)
    expect(stats.played).toBe(3)
  })

  it('keeps the lowest order score as the best', () => {
    let stats = recordResult(emptyGameStats(), { date: '2026-10-27', score: 8, grid: '🟥', better: 'lower' })
    stats = recordResult(stats, { date: '2026-10-28', score: 2, grid: '🟨', better: 'lower' })
    stats = recordResult(stats, { date: '2026-10-29', score: 6, grid: '🟧', better: 'lower' })
    expect(stats.bestScore).toBe(2)
    expect(stats.lastScore).toBe(6)
  })
})

describe('weekly calls', () => {
  function fixture(overrides: Partial<CallFixture> = {}): CallFixture {
    return {
      id: 1,
      name: 'Demo Ranking Five (fictional fixture)',
      category: 'Snooker',
      categorySlug: 'snooker',
      startsOn: '2026-11-02',
      weekKey: '2026-W45',
      isDemo: true,
      replay: false,
      outcomes: [
        { id: 'a', label: 'Demo Player A', probability: 0.62 },
        { id: 'b', label: 'Demo Player B', probability: 0.38 },
      ],
      enginePickId: 'a',
      enginePickLabel: 'Demo Player A',
      engineProbability: 0.62,
      actualId: null,
      actualLabel: null,
      ...overrides,
    }
  }

  it('has no favourite when the locked probabilities tie', () => {
    expect(engineFavourite([
      { id: 'a', label: 'A', probability: 0.5 },
      { id: 'b', label: 'B', probability: 0.5 },
    ])).toBeNull()
    expect(engineFavourite([
      { id: 'b', label: 'B', probability: 0.2 },
      { id: 'a', label: 'A', probability: 0.8 },
    ])?.id).toBe('a')
  })

  it('scores a call only once the result is in, against that result and the locked forecast', () => {
    const open = scoreCall(fixture(), 'b', '2026-10-27')
    expect(open.status).toBe('open')
    expect(open.youCorrect).toBeNull()
    const waiting = scoreCall(fixture({ startsOn: '2026-10-20' }), 'a', '2026-10-27')
    expect(waiting.status).toBe('waiting')
    const scored = scoreCall(fixture({ actualId: 'b', actualLabel: 'Demo Player B' }), 'b', '2026-10-27')
    expect(scored).toMatchObject({ status: 'scored', youCorrect: true, engineCorrect: false, sameAsEngine: false })
    const missed = scoreCall(fixture({ actualId: 'a', actualLabel: 'Demo Player A' }), null, '2026-10-27')
    expect(missed.youCorrect).toBeNull()
    expect(missed.engineCorrect).toBe(true)
    const summary = summariseCalls([scored, missed, open])
    expect(summary.you).toEqual({ correct: 1, scored: 1 })
    expect(summary.engine).toEqual({ correct: 1, scored: 2 })
    clean(JSON.stringify(PLAY_COPY))
    clean(Object.values(SHARE_TITLES).join(' '))
  })
})

describe('shuffle', () => {
  it('keeps every item and repeats for the same seed', () => {
    const items = ['a', 'b', 'c', 'd', 'e']
    const once = shuffle(items, seededRandom('2026-10-27'))
    const twice = shuffle(items, seededRandom('2026-10-27'))
    expect(once).toEqual(twice)
    expect([...once].sort()).toEqual([...items].sort())
    expect(once).not.toEqual(shuffle(items, seededRandom('2026-10-28')))
  })
})
