'use client'

import { useState } from 'react'

import { PLAY_COPY } from '@/lib/play/copy'
import { ukWeekRange } from '@/lib/play/clock'
import { scoreCall, summariseCalls } from '@/lib/play/picks'
import type { CallFixture, CallRow } from '@/lib/play/types'
import { formatUkDate } from '@/lib/format'

import { DemoNote, HowToPlay, SoundButton } from './play-ui'
import { useSoundPreference } from './use-play'
import { loadDevice, saveDevice, useDevice } from './device'

const HOW_TO = [
  'Pick who you think will finish first in each match. Everyone sees the same list.',
  PLAY_COPY.noStake,
  'Once the result is in, your pick is marked against that result and against the outcome the locked forecast thought was most likely.',
  PLAY_COPY.device,
  PLAY_COPY.earlier,
]

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

function Verdict({ row }: { row: CallRow }) {
  if (row.status !== 'scored') {
    return <span className="play-mark">{row.status === 'waiting' ? '— Waiting for the result' : '— Not played yet'}</span>
  }
  if (row.youCorrect == null) return <span className="play-mark">— No call stored</span>
  if (row.youCorrect) {
    return (
      <span className="play-mark play-mark-correct">
        <span aria-hidden="true">✓ </span>Your call matched the result
      </span>
    )
  }
  return (
    <span className="play-mark play-mark-wrong">
      <span aria-hidden="true">✗ </span>Your call missed the result
    </span>
  )
}

function EngineLine({ fixture, row }: { fixture: CallFixture; row: CallRow }) {
  if (!fixture.enginePickLabel) return <p>The locked forecast has no unique most likely outcome.</p>
  const chance = fixture.engineProbability == null ? '' : ` (${percent(fixture.engineProbability)})`
  if (row.status !== 'scored' || row.engineCorrect == null) {
    return (
      <p>
        Locked forecast’s most likely outcome: {fixture.enginePickLabel}
        {chance}.
      </p>
    )
  }
  return (
    <p>
      Locked forecast’s most likely outcome: {fixture.enginePickLabel}
      {chance}.{' '}
      <span className={row.engineCorrect ? 'play-mark play-mark-correct' : 'play-mark play-mark-wrong'}>
        <span aria-hidden="true">{row.engineCorrect ? '✓ ' : '✗ '}</span>
        {row.engineCorrect ? 'Forecast matched the result' : 'Forecast missed the result'}
      </span>
    </p>
  )
}

function FixtureCard({
  fixture,
  today,
  pick,
  onPick,
}: {
  fixture: CallFixture
  today: string
  pick: string | null
  onPick: (id: string) => void
}) {
  const row = scoreCall(fixture, pick, today)
  const locked = row.status === 'scored'
  return (
    <fieldset className="play-fixture" disabled={locked}>
      <legend>{fixture.name}</legend>
      <p className="meta">
        {fixture.category} · {formatUkDate(fixture.startsOn)}
        {fixture.isDemo ? ' · Demonstration' : ''}
        {fixture.replay ? ' · Replay, not issued live' : ''}
      </p>
      <div className="play-options" role="radiogroup" aria-label={`Your call for ${fixture.name}`}>
        {fixture.outcomes.map((outcome) => (
          <label key={outcome.id} className="play-option">
            <input
              type="radio"
              name={`call-${fixture.id}`}
              value={outcome.id}
              checked={pick === outcome.id}
              onChange={() => onPick(outcome.id)}
            />
            <span>{outcome.label}</span>
          </label>
        ))}
      </div>
      <EngineLine fixture={fixture} row={row} />
      {fixture.actualLabel ? <p>Result: {fixture.actualLabel}.</p> : <p>Result: not in yet.</p>}
      <p>
        <Verdict row={row} />
      </p>
    </fieldset>
  )
}

export function PicksClient({
  today,
  demo,
  current,
  earlier,
}: {
  today: string
  demo: boolean
  current: CallFixture[]
  earlier: CallFixture[]
}) {
  const { sound, toggle } = useSoundPreference()
  const device = useDevice()
  const [started, setStarted] = useState(false)
  const picks = device.picks

  function onPick(fixtureId: number, outcomeId: string) {
    const current = loadDevice()
    saveDevice({ ...current, picks: { ...current.picks, [String(fixtureId)]: outcomeId } })
  }

  const rows = [...current, ...earlier].map((fixture) => scoreCall(fixture, picks[String(fixture.id)] ?? null, today))
  const summary = summariseCalls(rows)
  const weeks = new Map<string, CallFixture[]>()
  for (const fixture of current) {
    const list = weeks.get(fixture.weekKey) ?? []
    list.push(fixture)
    weeks.set(fixture.weekKey, list)
  }

  return (
    <div className="play">
      <div className="play-toolbar">
        <SoundButton sound={sound} onToggle={toggle} />
        <p className="meta">{PLAY_COPY.sound}</p>
      </div>
      <DemoNote on={demo} />
      <p>{PLAY_COPY.noStake}</p>
      {!started && Object.keys(picks).length === 0 ? <HowToPlay steps={HOW_TO} onStart={() => setStarted(true)} /> : (
        <>
          <p>
            Your calls {summary.you.correct} of {summary.you.scored} matched the result. The locked forecast matched{' '}
            {summary.engine.correct} of {summary.engine.scored}. A fixture with no result yet is not in those counts.
          </p>
          {[...weeks.entries()].map(([week, fixtures]) => (
            <section key={week}>
              <h2>Week of {formatUkDate(ukWeekRange(fixtures[0].startsOn).start)}</h2>
              {fixtures.map((fixture) => (
                <FixtureCard
                  key={fixture.id}
                  fixture={fixture}
                  today={today}
                  pick={picks[String(fixture.id)] ?? null}
                  onPick={(outcomeId) => onPick(fixture.id, outcomeId)}
                />
              ))}
            </section>
          ))}
          {current.length === 0 ? <p className="empty">No locked forecasts fall in these UK dates.</p> : null}
          {earlier.length > 0 ? (
            <section>
              <h2>Results already in</h2>
              <p>{PLAY_COPY.earlier}</p>
              {earlier.map((fixture) => (
                <FixtureCard
                  key={fixture.id}
                  fixture={fixture}
                  today={today}
                  pick={picks[String(fixture.id)] ?? null}
                  onPick={(outcomeId) => onPick(fixture.id, outcomeId)}
                />
              ))}
            </section>
          ) : null}
        </>
      )}
    </div>
  )
}
