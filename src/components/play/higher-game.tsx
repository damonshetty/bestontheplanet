'use client'

import { useState } from 'react'

import { PLAY_COPY } from '@/lib/play/copy'
import { higherShare, hitGrid, shareCard, SHARE_TITLES } from '@/lib/play/share'
import type { HigherPuzzle } from '@/lib/play/types'

import { playTone } from './sound'
import { Citation, DemoNote, HowToPlay, Mark, ShareButton, SoundButton, StatLine } from './play-ui'
import { usePlaySession } from './use-play'

const HOW_TO = [
  PLAY_COPY.sameDay,
  'You see one player’s rating, or their place on the list, and only the name of the next player.',
  'Closer to number 1 is higher on the list. A higher rating is a bigger number.',
  'You find out straight away if you were right, with a link to the ranking.',
  'The share grid has no names. Finish on back-to-back UK days and this device keeps a streak.',
  PLAY_COPY.device,
]

export function HigherGame({
  puzzle,
  dateLabel,
  shareUrl,
}: {
  puzzle: HigherPuzzle
  dateLabel: string
  shareUrl: string
}) {
  const session = usePlaySession('higher', puzzle.date, 'higher')
  const [step, setStep] = useState(0)
  const [hits, setHits] = useState<boolean[]>([])
  const [picked, setPicked] = useState<'higher' | 'lower' | null>(null)
  const done = hits.length === puzzle.steps.length
  const current = puzzle.steps[step]

  function choose(answer: 'higher' | 'lower') {
    if (!current || picked || done) return
    playTone(session.sound, answer === current.answer ? 660 : 220)
    setPicked(answer)
  }

  function revealNext() {
    if (!current || !picked || done) return
    const nextHits = [...hits, picked === current.answer]
    if (nextHits.length >= puzzle.steps.length) {
      setHits(nextHits)
      session.finish(nextHits.filter(Boolean).length, hitGrid(nextHits))
      return
    }
    setHits(nextHits)
    setPicked(null)
    setStep(step + 1)
  }

  const valueLabel = puzzle.metric === 'rating' ? 'Rating' : 'Place on the list'
  const shownValue = (value: number) => (puzzle.metric === 'rank' ? `No. ${value}` : String(value))

  return (
    <div className="play">
      <div className="play-toolbar">
        <SoundButton sound={session.sound} onToggle={session.toggleSound} />
        <p className="meta">{PLAY_COPY.sound}</p>
      </div>
      <DemoNote on={puzzle.demo} />
      {session.ready ? <StatLine stats={session.stats} bestLabel="Best correct" /> : <p>Loading this device&apos;s streak.</p>}
      {!session.ready ? null : session.already && !session.started && !done ? (
        <section className="play-card">
          <h2>Today&apos;s puzzle is done on this device</h2>
          <p>
            {session.already.score} of {puzzle.steps.length} correct. The streak counts a finished UK date once.
          </p>
          <ShareButton
            text={shareCard({
              title: SHARE_TITLES.higher,
              dateLabel,
              grid: session.already.grid,
              scoreLine: `${session.already.score}/${puzzle.steps.length}`,
              url: shareUrl,
            })}
          />
        </section>
      ) : !session.started && !done ? (
        <HowToPlay steps={HOW_TO} onStart={session.start} />
      ) : done ? (
        <section className="play-card">
          <h2>
            {hits.filter(Boolean).length} of {hits.length} correct
          </h2>
          <p>
            {puzzle.category} · {valueLabel.toLowerCase()} · {dateLabel}
          </p>
          <p>
            Source: <Citation sourceUrl={puzzle.sourcePath} sourceLabel={puzzle.sourceLabel} />
          </p>
          <ShareButton text={higherShare(dateLabel, hits, shareUrl)} />
        </section>
      ) : current ? (
        <section className="play-card">
          <p className="kicker">
            {puzzle.category} · step {step + 1} of {puzzle.steps.length}
          </p>
          <h2>{puzzle.prompt}</h2>
          <p className="play-shown">
            <span className="play-name">{current.shown.name}</span>
            <span className="play-value">
              {valueLabel} {shownValue(current.shownValue)}
            </span>
          </p>
          <p className="play-name">{current.hidden.name}</p>
          <div className="play-actions">
            <button type="button" onClick={() => choose('higher')} disabled={picked != null}>
              <span aria-hidden="true">↑ </span>
              {puzzle.metric === 'rating' ? 'Higher rating' : 'Higher on the list'}
            </button>
            <button type="button" className="play-ghost" onClick={() => choose('lower')} disabled={picked != null}>
              <span aria-hidden="true">↓ </span>
              {puzzle.metric === 'rating' ? 'Lower rating' : 'Lower on the list'}
            </button>
          </div>
          <p className="play-feedback" role="status" aria-live="polite">
            {picked ? (
              <>
                <Mark kind={picked === current.answer ? 'correct' : 'wrong'} /> {current.hidden.name} is{' '}
                {shownValue(current.hiddenValue)}. {valueLabel}.{' '}
                <Citation sourceUrl={puzzle.sourcePath} sourceLabel={puzzle.sourceLabel} />
              </>
            ) : (
              'The next number stays hidden until you answer.'
            )}
          </p>
          {picked ? (
            <button type="button" onClick={revealNext}>
              {step + 1 >= puzzle.steps.length ? 'See score' : 'Next player'}
            </button>
          ) : null}
        </section>
      ) : null}
    </div>
  )
}
