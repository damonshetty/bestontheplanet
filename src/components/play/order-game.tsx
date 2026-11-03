'use client'

import { useState } from 'react'

import { PLAY_COPY } from '@/lib/play/copy'
import { orderErrors, orderScore } from '@/lib/play/daily'
import { orderShare, shareCard, SHARE_TITLES } from '@/lib/play/share'
import type { OrderPuzzle, PlayPerson } from '@/lib/play/types'

import { playTone } from './sound'
import { Citation, DemoNote, DistanceMark, HowToPlay, ShareButton, SoundButton, StatLine } from './play-ui'
import { usePlaySession } from './use-play'

const HOW_TO = [
  PLAY_COPY.sameDay,
  'Five names from one ranking. Use Up and Down so the best is at the top.',
  'Your score is how many places each name is from the right spot. Lower is better.',
  'The share grid shows how far off you were, not the names.',
  PLAY_COPY.device,
]

export function OrderGame({
  puzzle,
  dateLabel,
  shareUrl,
}: {
  puzzle: OrderPuzzle
  dateLabel: string
  shareUrl: string
}) {
  const session = usePlaySession('order', puzzle.date, 'lower')
  const byCode = new Map(puzzle.people.map((person) => [person.personCode, person]))
  const [order, setOrder] = useState<string[]>(puzzle.display)
  const [errors, setErrors] = useState<number[] | null>(null)

  function move(index: number, direction: -1 | 1) {
    if (errors) return
    const nextIndex = index + direction
    if (nextIndex < 0 || nextIndex >= order.length) return
    const next = [...order]
    const current = next[index]
    next[index] = next[nextIndex]
    next[nextIndex] = current
    setOrder(next)
  }

  function rowErrors(codes: string[], distances: number[]): number[] {
    const trueOrder = puzzle.people.map((person) => person.personCode)
    return codes.map((code) => distances[trueOrder.indexOf(code)] ?? codes.length)
  }

  function check() {
    if (errors) return
    const trueOrder = puzzle.people.map((person) => person.personCode)
    const distances = orderErrors(trueOrder, order)
    const shown = rowErrors(order, distances)
    setErrors(shown)
    const total = orderScore(distances)
    playTone(session.sound, total === 0 ? 660 : 220)
    session.finish(total, orderShare(dateLabel, shown, shareUrl).split('\n')[2] ?? '')
  }

  function personAt(code: string): PlayPerson | undefined {
    return byCode.get(code)
  }

  return (
    <div className="play">
      <div className="play-toolbar">
        <SoundButton sound={session.sound} onToggle={session.toggleSound} />
        <p className="meta">{PLAY_COPY.sound}</p>
      </div>
      <DemoNote on={puzzle.demo} />
      {session.ready ? <StatLine stats={session.stats} bestLabel="Best places off" /> : <p>Loading this device&apos;s streak.</p>}
      {!session.ready ? null : session.already && !session.started ? (
        <section className="play-card">
          <h2>Today&apos;s puzzle is done on this device</h2>
          <p>
            {session.already.score} place{session.already.score === 1 ? '' : 's'} off. Lower is better. The streak counts a finished UK date once.
          </p>
          <ShareButton
            text={shareCard({
              title: SHARE_TITLES.order,
              dateLabel,
              grid: session.already.grid,
              scoreLine: `${session.already.score} place${session.already.score === 1 ? '' : 's'} off`,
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
          <h2>{puzzle.prompt}</h2>
          <ol className="play-order">
            {order.map((code, index) => {
              const person = personAt(code)
              const error = errors?.[index]
              return (
                <li key={code}>
                  <span className="play-place">{index + 1}</span>
                  <span>
                    <span className="play-name">{person?.name ?? code}</span>
                    {error != null ? (
                      <span className="play-distance">
                        {' '}
                        <DistanceMark error={error} />
                      </span>
                    ) : null}
                  </span>
                  <span className="play-order-actions">
                    <button type="button" className="play-icon" aria-label={`Move ${person?.name ?? 'player'} up`} onClick={() => move(index, -1)} disabled={index === 0 || errors != null}>
                      Up
                    </button>
                    <button type="button" className="play-icon" aria-label={`Move ${person?.name ?? 'player'} down`} onClick={() => move(index, 1)} disabled={index === order.length - 1 || errors != null}>
                      Down
                    </button>
                  </span>
                </li>
              )
            })}
          </ol>
          <p className="play-feedback" role="status" aria-live="polite">
            {errors ? (
              <>
                {orderScore(errors)} place{orderScore(errors) === 1 ? '' : 's'} off in total. The right order puts the best first.{' '}
                <Citation sourceUrl={puzzle.sourcePath} sourceLabel={puzzle.sourceLabel} />
              </>
            ) : (
              'Use Up and Down to change the order, then check it.'
            )}
          </p>
          {errors ? (
            <ShareButton text={orderShare(dateLabel, errors, shareUrl)} />
          ) : (
            <button type="button" onClick={check}>
              Check order
            </button>
          )}
        </section>
      )}
    </div>
  )
}
