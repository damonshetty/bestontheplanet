export const SHARE_TITLES = {
  higher: 'Higher or Lower',
  order: 'Order these 5',
  clue: "Who's number 1?",
  quiz: 'Quiz',
} as const

export function distanceEmoji(error: number): string {
  if (error <= 0) return '🟩'
  if (error === 1) return '🟨'
  if (error === 2) return '🟧'
  return '🟥'
}

export function hitGrid(hits: boolean[]): string {
  return hits.map((hit) => (hit ? '🟩' : '🟥')).join('')
}

export function orderGrid(errors: number[]): string {
  return errors.map((error) => distanceEmoji(error)).join('')
}

export function shareCard(input: { title: string; dateLabel: string; grid: string; scoreLine: string; url: string }): string {
  return [`Best on the Planet · ${input.title}`, input.dateLabel, input.grid, input.scoreLine, input.url].join('\n')
}

export function higherShare(dateLabel: string, hits: boolean[], url: string): string {
  const correct = hits.filter(Boolean).length
  return shareCard({
    title: SHARE_TITLES.higher,
    dateLabel,
    grid: hitGrid(hits),
    scoreLine: `${correct}/${hits.length}`,
    url,
  })
}

export function orderShare(dateLabel: string, errors: number[], url: string): string {
  const total = errors.reduce((sum, error) => sum + error, 0)
  return shareCard({
    title: SHARE_TITLES.order,
    dateLabel,
    grid: orderGrid(errors),
    scoreLine: `${total} place${total === 1 ? '' : 's'} off`,
    url,
  })
}

export function clueShare(dateLabel: string, hit: boolean, url: string): string {
  return shareCard({
    title: SHARE_TITLES.clue,
    dateLabel,
    grid: hit ? '🟩' : '🟥',
    scoreLine: hit ? 'Solved' : 'Missed',
    url,
  })
}

export function quizShare(difficulty: string, dateLabel: string, hits: boolean[], url: string): string {
  const correct = hits.filter(Boolean).length
  const title = `${difficulty.slice(0, 1).toUpperCase()}${difficulty.slice(1)} ${SHARE_TITLES.quiz}`
  return shareCard({
    title,
    dateLabel,
    grid: hitGrid(hits),
    scoreLine: `${correct}/${hits.length}`,
    url,
  })
}
