'use client'

import Link from 'next/link'

import { formatUkDate } from '@/lib/format'
import type { CluePuzzle, HigherPuzzle, OrderPuzzle } from '@/lib/play/types'

import { ClueGame } from './clue-game'
import { HigherGame } from './higher-game'
import { OrderGame } from './order-game'
import { useDaily } from './use-daily'

function Waiting() {
  return (
    <p className="meta" role="status">
      Building today&apos;s puzzle…
    </p>
  )
}

function StaleNote({ date }: { date: string }) {
  return <p className="meta">Today&apos;s puzzle could not be built here, so this is the puzzle for {formatUkDate(date)}.</p>
}

type Props<T> = { initialDate: string; puzzle: T | null; shareUrl: string; title: string; emptyText: string }

export function DailyHigher({ initialDate, puzzle, shareUrl, title, emptyText }: Props<HigherPuzzle>) {
  const daily = useDaily(initialDate, puzzle, (set) => set.higher)
  return (
    <>
      <p className="kicker">Daily · {formatUkDate(daily.date)}</p>
      <h1 className="page-title">{title}</h1>
      {daily.stale ? <StaleNote date={daily.date} /> : null}
      {daily.loading ? (
        <Waiting />
      ) : daily.value ? (
        <HigherGame key={daily.date} puzzle={daily.value} dateLabel={formatUkDate(daily.date)} shareUrl={shareUrl} />
      ) : (
        <p className="empty">{emptyText}</p>
      )}
    </>
  )
}

export function DailyOrder({ initialDate, puzzle, shareUrl, title, emptyText }: Props<OrderPuzzle>) {
  const daily = useDaily(initialDate, puzzle, (set) => set.order)
  return (
    <>
      <p className="kicker">Daily · {formatUkDate(daily.date)}</p>
      <h1 className="page-title">{title}</h1>
      {daily.stale ? <StaleNote date={daily.date} /> : null}
      {daily.loading ? (
        <Waiting />
      ) : daily.value ? (
        <OrderGame key={daily.date} puzzle={daily.value} dateLabel={formatUkDate(daily.date)} shareUrl={shareUrl} />
      ) : (
        <p className="empty">{emptyText}</p>
      )}
    </>
  )
}

export function DailyClue({ initialDate, puzzle, shareUrl, title, emptyText }: Props<CluePuzzle>) {
  const daily = useDaily(initialDate, puzzle, (set) => set.clue)
  return (
    <>
      <p className="kicker">Daily · {formatUkDate(daily.date)}</p>
      <h1 className="page-title">{title}</h1>
      {daily.stale ? <StaleNote date={daily.date} /> : null}
      {daily.loading ? (
        <Waiting />
      ) : daily.value ? (
        <ClueGame key={daily.date} puzzle={daily.value} dateLabel={formatUkDate(daily.date)} shareUrl={shareUrl} />
      ) : (
        <p className="empty">{emptyText}</p>
      )}
    </>
  )
}

type HubSummary = { higher: string | null; order: string | null; clue: string | null }

export function DailyHub({ initialDate, summary, children }: { initialDate: string; summary: HubSummary; children?: React.ReactNode }) {
  const daily = useDaily(initialDate, summary, (set) => ({
    higher: set.higher?.category ?? null,
    order: set.order?.category ?? null,
    clue: set.clue?.category ?? null,
  }))
  return (
    <>
      <p className="kicker">Daily · {formatUkDate(daily.date)}</p>
      <h1 className="page-title">Games</h1>
      {children}
      <ul className="play-hub">
        <li>
          <Link href="/games/higher-or-lower">
            <strong>Higher or lower</strong>
            <span>{daily.value.higher ? `${daily.value.higher}. A rating, or a place on the list.` : 'Needs a ranking with five or more people.'}</span>
          </Link>
        </li>
        <li>
          <Link href="/games/order-five">
            <strong>Order these 5</strong>
            <span>{daily.value.order ? `${daily.value.order}. Scored by how far each pick is.` : 'Needs a ranking with five or more people.'}</span>
          </Link>
        </li>
        <li>
          <Link href="/games/whos-number-one">
            <strong>Who&apos;s number 1?</strong>
            <span>{daily.value.clue ? `${daily.value.clue}. Three clues, three names.` : 'Needs a ranking with three or more people.'}</span>
          </Link>
        </li>
        <li>
          <Link href="/games/picks">
            <strong>Weekly calls</strong>
            <span>Compared with the locked forecast and the result. Nothing is won or lost.</span>
          </Link>
        </li>
      </ul>
    </>
  )
}
