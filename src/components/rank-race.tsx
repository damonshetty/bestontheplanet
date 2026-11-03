'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'

import { raceSvg, type RaceFrame } from '@/lib/charts/race'
import { formatUkDate } from '@/lib/format'

function subscribeReduced(onStoreChange: () => void) {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)')
  media.addEventListener('change', onStoreChange)
  return () => media.removeEventListener('change', onStoreChange)
}

function reducedNow() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function RankRace({ frames }: { frames: RaceFrame[] }) {
  const reduced = useSyncExternalStore(subscribeReduced, reducedNow, () => false)
  const [index, setIndex] = useState(() => Math.max(0, frames.length - 1))
  const [playing, setPlaying] = useState(false)
  const safeIndex = frames.length === 0 ? 0 : Math.min(index, frames.length - 1)
  const frame = frames[safeIndex]

  useEffect(() => {
    if (!playing || reduced || frames.length < 2 || safeIndex >= frames.length - 1) return
    const timer = window.setTimeout(() => {
      const next = Math.min(frames.length - 1, safeIndex + 1)
      setIndex(next)
      if (next >= frames.length - 1) setPlaying(false)
    }, 800)
    return () => window.clearTimeout(timer)
  }, [playing, reduced, frames.length, safeIndex])

  if (!frame) return <p className="empty">No stored snapshot to race.</p>

  const roster = new Map<string, RaceFrame['entries'][number]>()
  for (const item of frames) {
    for (const entry of item.entries) {
      if (!roster.has(entry.personCode)) roster.set(entry.personCode, entry)
    }
  }
  const current = new Map(frame.entries.map((entry) => [entry.personCode, entry]))
  const rows = Math.max(frame.entries.length, 1)
  const maxScore = Math.max(...frame.entries.map((entry) => entry.score ?? 0), 1)

  return (
    <div className="race-panel">
      <div className="race-controls">
        <button
          type="button"
          aria-pressed={playing && !reduced}
          disabled={frames.length < 2 || reduced}
          onClick={() => {
            if (playing) {
              setPlaying(false)
              return
            }
            if (safeIndex >= frames.length - 1) setIndex(0)
            setPlaying(true)
          }}
        >
          {playing && !reduced ? 'Pause' : 'Play'}
        </button>
        <label>
          Snapshot
          <input
            type="range"
            min={0}
            max={Math.max(0, frames.length - 1)}
            step={1}
            value={safeIndex}
            disabled={frames.length < 2}
            aria-valuetext={`${formatUkDate(frame.asOf)}, ${frame.kind}`}
            onChange={(event) => {
              setPlaying(false)
              setIndex(Number(event.target.value))
            }}
          />
        </label>
        <p>
          {formatUkDate(frame.asOf)} · {frame.kind}
          {frames.length < 2 ? '. One stored snapshot, so there is nothing to play.' : ''}
          {reduced ? ' Motion is reduced, so the sheet steps instead of sliding.' : ''}
        </p>
      </div>
      <div className="race" style={{ height: `${rows * 2.7}rem` }} aria-hidden="true">
        {[...roster.values()].map((seed) => {
          const entry = current.get(seed.personCode)
          if (!entry) return null
          const width = `${Math.max(8, ((entry.score ?? maxScore) / maxScore) * 100)}%`
          return (
            <div key={entry.personCode} className="race-row" style={{ transform: `translateY(${(entry.rank - 1) * 2.7}rem)` }}>
              <span className="race-rank">{entry.rank}</span>
              <span className="race-name" style={{ color: entry.colour }}>
                {entry.name}
              </span>
              <span className="race-track">
                <span className="race-bar" style={{ width, background: entry.colour }} />
              </span>
              <span className="race-score">{entry.score == null ? '–' : entry.score.toFixed(1)}</span>
            </div>
          )
        })}
      </div>
      <div className="chart-export" hidden dangerouslySetInnerHTML={{ __html: raceSvg(frame) }} />
      <table className="sr-only">
        <caption>
          Top {frame.entries.length} on {formatUkDate(frame.asOf)}
        </caption>
        <thead>
          <tr>
            <th>Rank</th>
            <th>Name</th>
            <th>Score</th>
          </tr>
        </thead>
        <tbody>
          {frame.entries.map((entry) => (
            <tr key={entry.personCode}>
              <td>{entry.rank}</td>
              <td>{entry.name}</td>
              <td>{entry.score == null ? 'Not stored' : entry.score.toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
