'use client'

import { useState } from 'react'

import { PLAY_COPY } from '@/lib/play/copy'
import { scoreAnswers } from '@/lib/play/quiz'
import { quizShare } from '@/lib/play/share'
import type { PlayQuestion } from '@/lib/play/types'

import { playTone } from './sound'
import { Citation, DemoNote, Mark, ShareButton, SoundButton } from './play-ui'
import { useSoundPreference } from './use-play'

export function QuizPlayer({
  questions,
  difficultyLabel,
  dateLabel,
  shareUrl,
}: {
  questions: PlayQuestion[]
  difficultyLabel: string
  dateLabel: string
  shareUrl: string
}) {
  const { sound, toggle } = useSoundPreference()
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null))
  const [done, setDone] = useState(false)
  const question = questions[index]
  const chosen = answers[index]
  const answered = chosen != null

  function choose(optionIndex: number) {
    if (answered || !question) return
    const next = [...answers]
    next[index] = optionIndex
    setAnswers(next)
    playTone(sound, optionIndex === question.correctIndex ? 660 : 220)
  }

  function advance() {
    if (index + 1 >= questions.length) {
      setDone(true)
      return
    }
    setIndex(index + 1)
  }

  if (!question) return <p className="empty">This set has no questions yet.</p>

  const score = scoreAnswers(questions, answers)
  const hits = questions.map((item, itemIndex) => answers[itemIndex] === item.correctIndex)

  return (
    <div className="play">
      <div className="play-toolbar">
        <SoundButton sound={sound} onToggle={toggle} />
        <p className="meta">{PLAY_COPY.sound}</p>
      </div>
      <DemoNote on={questions.some((item) => item.isDemo)} />
      {done ? (
        <section className="play-card" aria-labelledby="quiz-score">
          <h2 id="quiz-score">
            {score.correct} of {score.total} correct
          </h2>
          <p>That is the end of the {difficultyLabel.toLowerCase()} set. No account is needed, and the score stays on this page.</p>
          <ol className="play-recap">
            {questions.map((item, itemIndex) => (
              <li key={item.id}>
                <Mark kind={hits[itemIndex] ? 'correct' : 'wrong'} /> {item.question}
              </li>
            ))}
          </ol>
          <ShareButton text={quizShare(difficultyLabel, dateLabel, hits, shareUrl)} />
        </section>
      ) : (
        <section className="play-card" aria-labelledby="quiz-question">
          <p className="kicker">
            Question {index + 1} of {questions.length}
          </p>
          <h2 id="quiz-question">{question.question}</h2>
          <p className="meta">
            {question.origin === 'official' ? 'From our method' : 'From our ranking'}
            {question.isDemo ? ' · Demonstration' : ''}
          </p>
          <div className="play-options" role="group" aria-label="Answers">
            {question.options.map((option, optionIndex) => {
              const isCorrect = optionIndex === question.correctIndex
              const isChosen = optionIndex === chosen
              const className = [
                'play-choice',
                answered && isCorrect ? 'is-correct' : '',
                answered && isChosen && !isCorrect ? 'is-wrong' : '',
              ]
                .filter(Boolean)
                .join(' ')
              return (
                <button
                  key={option}
                  type="button"
                  className={className}
                  onClick={() => choose(optionIndex)}
                  disabled={answered}
                  aria-pressed={isChosen}
                >
                  <span>{option}</span>
                  {answered && isCorrect ? <Mark kind="correct" /> : null}
                  {answered && isChosen && !isCorrect ? <Mark kind="wrong" /> : null}
                </button>
              )
            })}
          </div>
          <p className="play-feedback" role="status" aria-live="polite">
            {answered ? (
              <>
                {chosen === question.correctIndex ? 'Correct. ' : 'Not this one. '}
                {question.explanation}{' '}
                <Citation sourceUrl={question.sourceUrl} sourceLabel={question.sourceLabel} />
              </>
            ) : (
              'Choose one answer. The source is shown straight away.'
            )}
          </p>
          {answered ? (
            <button type="button" onClick={advance}>
              {index + 1 >= questions.length ? 'See score' : 'Next question'}
            </button>
          ) : null}
        </section>
      )}
    </div>
  )
}
