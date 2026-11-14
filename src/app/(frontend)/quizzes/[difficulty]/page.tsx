import Link from 'next/link'
import { notFound } from 'next/navigation'

import { QuizPlayer } from '@/components/play/quiz-player'
import { DemoFlag } from '@/components/shell'
import { ukDateISO } from '@/lib/play/clock'
import { PLAY_COPY } from '@/lib/play/copy'
import { loadQuizSet } from '@/lib/play/quiz-store'
import { isQuizDifficulty } from '@/lib/play/types'
import { formatUkDate } from '@/lib/format'
import { pageMetadata } from '@/lib/seo'
import { absoluteUrl } from '@/lib/site'

type Args = { params: Promise<{ difficulty: string }> }

export async function generateMetadata({ params }: Args) {
  const { difficulty } = await params
  if (!isQuizDifficulty(difficulty)) return {}
  const title = `${difficulty.slice(0, 1).toUpperCase()}${difficulty.slice(1)} quiz`
  return pageMetadata({
    title,
    description: 'A short quiz with instant feedback, a source for every answer, and a score at the end.',
    path: `/quizzes/${difficulty}`,
    indexable: false,
  })
}

export default async function QuizDifficultyPage({ params }: Args) {
  const { difficulty } = await params
  if (!isQuizDifficulty(difficulty)) notFound()
  const set = await loadQuizSet(difficulty)
  const title = `${difficulty.slice(0, 1).toUpperCase()}${difficulty.slice(1)}`
  const today = ukDateISO()
  return (
    <article>
      <p className="crumbs">
        <Link href="/quizzes">Quizzes</Link>
        <span aria-hidden="true"> / </span>
        <span>{title}</span>
      </p>
      <p className="kicker">{title}</p>
      <h1 className="page-title">{title} quiz</h1>
      <p className="dek">
        Choose an answer. Correct and incorrect are marked with a symbol and words, then the explanation and the source. The
        score is at the end.
      </p>
      <DemoFlag on={set.demo} />
      {set.demo ? <p>{PLAY_COPY.demo}</p> : null}
      {set.questions.length === 0 ? (
        <p className="empty">
          This set has no published questions yet. Add ranking snapshots or quiz questions in the admin.
        </p>
      ) : (
        <QuizPlayer
          questions={set.questions}
          difficultyLabel={title}
          dateLabel={formatUkDate(today)}
          shareUrl={absoluteUrl(`/quizzes/${difficulty}`)}
        />
      )}
    </article>
  )
}
