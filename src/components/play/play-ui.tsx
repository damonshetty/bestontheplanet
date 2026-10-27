'use client'

import Link from 'next/link'
import { useState } from 'react'

import { PLAY_COPY } from '@/lib/play/copy'
import { distanceEmoji } from '@/lib/play/share'

export function DemoNote({ on }: { on: boolean }) {
  if (!on) return null
  return <p className="flag demo">{PLAY_COPY.demo}</p>
}

export function Citation({ sourceUrl, sourceLabel }: { sourceUrl: string; sourceLabel: string }) {
  const className = 'play-cite'
  if (sourceUrl.startsWith('/') && !sourceUrl.startsWith('//')) {
    return (
      <Link className={className} href={sourceUrl}>
        {sourceLabel}
      </Link>
    )
  }
  return (
    <a className={className} href={sourceUrl} rel="noopener noreferrer">
      {sourceLabel}
    </a>
  )
}

export function Mark({ kind }: { kind: 'correct' | 'wrong' }) {
  if (kind === 'correct') {
    return (
      <span className="play-mark play-mark-correct">
        <span aria-hidden="true">✓ </span>Correct
      </span>
    )
  }
  return (
    <span className="play-mark play-mark-wrong">
      <span aria-hidden="true">✗ </span>Not this one
    </span>
  )
}

export function DistanceMark({ error }: { error: number }) {
  const label = error === 0 ? 'Exact' : error === 1 ? '1 place off' : `${error} places off`
  return (
    <span className={error === 0 ? 'play-mark play-mark-correct' : 'play-mark play-mark-off'}>
      <span aria-hidden="true">{distanceEmoji(error)} </span>
      {label}
    </span>
  )
}

export function SoundButton({ sound, onToggle }: { sound: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="play-ghost" aria-pressed={sound} onClick={onToggle}>
      {sound ? 'Sound on' : 'Sound off'}
    </button>
  )
}

export function ShareButton({ text }: { text: string }) {
  const [note, setNote] = useState('')
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ text })
        setNote('Share sheet opened.')
        return
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
    try {
      await navigator.clipboard.writeText(text)
      setNote('Copied. Paste it anywhere.')
    } catch {
      setNote('Copy failed. Select the result text below.')
    }
  }
  return (
    <div className="play-share">
      <button type="button" onClick={() => void share()}>
        Share result
      </button>
      <p role="status">{note}</p>
      <pre className="play-share-text">{text}</pre>
    </div>
  )
}

export function HowToPlay({
  steps,
  onStart,
}: {
  steps: string[]
  onStart: () => void
}) {
  return (
    <section className="play-card" aria-labelledby="how-to-play">
      <h2 id="how-to-play">How to play</h2>
      <ol className="play-steps">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p>{PLAY_COPY.howToFirst}</p>
      <button type="button" onClick={onStart}>
        Start today&apos;s puzzle
      </button>
    </section>
  )
}

export function StatLine({
  stats,
  bestLabel,
}: {
  stats: { streak: number; bestStreak: number; played: number; bestScore: number | null }
  bestLabel: string
}) {
  return (
    <dl className="play-stats">
      <div>
        <dt>Streak</dt>
        <dd>{stats.streak}</dd>
      </div>
      <div>
        <dt>Best streak</dt>
        <dd>{stats.bestStreak}</dd>
      </div>
      <div>
        <dt>Played</dt>
        <dd>{stats.played}</dd>
      </div>
      <div>
        <dt>{bestLabel}</dt>
        <dd>{stats.bestScore == null ? '—' : stats.bestScore}</dd>
      </div>
    </dl>
  )
}
