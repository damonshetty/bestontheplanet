'use client'

import { useState } from 'react'

import { PLAY_COPY } from '@/lib/play/copy'
import { clueShare, shareCard, SHARE_TITLES } from '@/lib/play/share'
import type { CluePuzzle } from '@/lib/play/types'

import { playTone } from './sound'
import { Citation, DemoNote, HowToPlay, Mark, ShareButton, SoundButton, StatLine } from './play-ui'
import { usePlaySession } from './use-play'

const HOW_TO = [
  PLAY_COPY.sameDay,
  'Three clues describe the current number 1. The name is not in the clues.',
  'Pick which of the three names the clues describe.',
  'The share grid is one square and does not name anyone.',
  PLAY_COPY.device,
]

export function ClueGame({
  puzzle,
  dateLabel,
  shareUrl,
}: {
  puzzle: CluePuzzle
  dateLabel: string
  shareUrl: string
}) {
  const session = usePlaySession('clue', puzzle.date, 'higher')
  const [picked, setPicked] = useState<string | null>(null)
  const answer = puzzle.choices.find((choice) => choice.personCode === puzzle.answerCode)
  const hit = picked != null && picked === puzzle.answerCode

  function choose(code: string) {
    if (picked) return
    const correct = code === puzzle.answerCode
    setPicked(code)
    playTone(session.sound, correct ? 660 : 220)
    session.finish(correct ? 1 : 0, correct ? '🟩' : '🟥')
  }

  return (
    <div className="play">
      <div className="play-toolbar">
        <SoundButton sound={session.sound} onToggle={session.toggleSound} />
        <p className="meta">{PLAY_COPY.sound}</p>
      </div>
      <DemoNote on={puzzle.demo} />
      {session.ready ? <StatLine stats={session.stats} bestLabel="Best (1 solved)" /> : <p>Loading this device&apos;s streak.</p>}
      {!session.ready ? null : session.already && !session.started ? (
        <section className="play-card">
          <h2>Today&apos;s puzzle is done on this device</h2>
          <p>{session.already.score === 1 ? 'Solved.' : 'Missed.'} The streak counts a finished UK date once.</p>
          <ShareButton
            text={shareCard({
              title: SHARE_TITLES.clue,
              dateLabel,
              grid: session.already.grid,
              scoreLine: session.already.score === 1 ? 'Solved' : 'Missed',
              url: shareUrl,
            })}
          />
        </section>
      ) : !session.started ? (
        <HowToPlay steps={HOW_TO} onStart={session.start} />
      ) : (
        <section className="play-card">
          <p className="kicker">
            {puzzle.category} · {dateLabel}
          </p>
          <h2>Who is number 1?</h2>
          <ol className="play-steps">
            {puzzle.clues.map((clue) => (
              <li key={clue}>{clue}</li>
            ))}
          </ol>
          <div className="play-options" role="group" aria-label="Names">
            {puzzle.choices.map((choice) => {
              const isAnswer = choice.personCode === puzzle.answerCode
              const isChosen = choice.personCode === picked
              const className = [
                'play-choice',
                picked && isAnswer ? 'is-correct' : '',
                picked && isChosen && !isAnswer ? 'is-wrong' : '',
              ]
                .filter(Boolean)
                .join(' ')
              return (
                <button
                  key={choice.personCode}
                  type="button"
                  className={className}
                  onClick={() => choose(choice.personCode)}
                  disabled={picked != null}
                >
                  <span>{choice.name}</span>
                  {picked && isAnswer ? <Mark kind="correct" /> : null}
                  {picked && isChosen && !isAnswer ? <Mark kind="wrong" /> : null}
                </button>
              )
            })}
          </div>
          <p className="play-feedback" role="status" aria-live="polite">
            {picked ? (
              <>
                <Mark kind={hit ? 'correct' : 'wrong'} /> {answer?.name ?? 'The number 1'} is number 1 in {puzzle.category}.{' '}
                <Citation sourceUrl={puzzle.sourcePath} sourceLabel={puzzle.sourceLabel} />
              </>
            ) : (
              'The clues are from the ranking card. Pick one name.'
            )}
          </p>
          {picked ? <ShareButton text={clueShare(dateLabel, hit, shareUrl)} /> : null}
        </section>
      )}
    </div>
  )
}
