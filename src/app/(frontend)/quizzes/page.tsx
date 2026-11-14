import Link from 'next/link'

import { DemoFlag } from '@/components/shell'
import { PLAY_COPY } from '@/lib/play/copy'
import { loadQuizSet } from '@/lib/play/quiz-store'
import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  title: 'Quizzes',
  description: 'Easy, medium and hard quizzes from our rankings and our published method. Each answer cites a source.',
  path: '/quizzes',
  indexable: false,
})

const SETS = [
  { difficulty: 'easy' as const, title: 'Easy', text: 'Who is number 1, and who is in the top 3.' },
  { difficulty: 'medium' as const, title: 'Medium', text: 'Who is higher on the list, and who has the better current-form score.' },
  { difficulty: 'hard' as const, title: 'Hard', text: 'Ratings, how many results are listed, who climbed, and how the forecast works.' },
]

export default async function QuizzesPage() {
  const sets = await Promise.all(SETS.map(async (set) => ({ ...set, quiz: await loadQuizSet(set.difficulty) })))
  const demo = sets.some((set) => set.quiz.demo)
  return (
    <article>
      <p className="kicker">Quiz</p>
      <h1 className="page-title">Quizzes</h1>
      <p className="dek">
        Three sets. An answer is marked straight away, with the explanation and the source. No account is needed. The score is
        shown at the end.
      </p>
      <DemoFlag on={demo} />
      {demo ? <p>{PLAY_COPY.demo} Questions about the method are from the methodology pages and are not demonstration data.</p> : null}
      <ul className="play-hub">
        {sets.map((set) => (
          <li key={set.difficulty}>
            <Link href={`/quizzes/${set.difficulty}`}>
              <strong>
                {set.title}
                <span className="meta"> · {set.quiz.questions.length} questions</span>
              </strong>
              <span>{set.text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </article>
  )
}
