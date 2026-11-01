import Link from 'next/link'
import { Fragment } from 'react'

import { ConfidenceMeter } from '@/components/confidence-meter'
import { MoveChip } from '@/components/move-chip'
import { CountUp, RatingChart, Sparkline } from '@/components/motion'
import { Portrait } from '@/components/portrait'
import { DemoFlag } from '@/components/shell'
import { WhyRanked } from '@/components/why-ranked'
import { ageBandLabel } from '@/lib/age'
import { getCatalogue, getPerson, type ResultView } from '@/lib/data'
import { formSeries } from '@/lib/form'
import { formatUkDate } from '@/lib/format'
import { findMeetings, type MeetingSide } from '@/lib/meetings'
import { pageMetadata } from '@/lib/seo'
import { sportTheme } from '@/lib/sports'

export const metadata = pageMetadata({
  title: 'Head to head',
  description: 'Compare any two players on current form, recent results and shared events.',
  path: '/compare',
})

type Args = { searchParams: Promise<{ a?: string; b?: string }> }

function parseRef(value: string | undefined): { category: string; person: string } | null {
  if (!value) return null
  const slash = value.indexOf('/')
  if (slash <= 0 || slash === value.length - 1) return null
  return { category: value.slice(0, slash), person: value.slice(slash + 1) }
}

function toSide(result: ResultView): MeetingSide {
  return {
    eventName: result.eventName,
    eventDate: result.eventDate,
    outcome: result.outcome,
    position: result.position,
    score: result.score,
    opponent: result.opponent,
    sourceUrl: result.sourceUrl,
  }
}

export default async function ComparePage({ searchParams }: Args) {
  const { a, b } = await searchParams
  const catalogue = await getCatalogue()
  const players = catalogue.filter((entry) => entry.kind === 'player')
  const sports = [...new Set(players.map((player) => player.sport).filter((sport): sport is string => Boolean(sport)))]
  const leftRef = parseRef(a)
  const rightRef = parseRef(b)
  const [left, right] = await Promise.all([
    leftRef ? getPerson(leftRef.category, leftRef.person) : Promise.resolve(null),
    rightRef ? getPerson(rightRef.category, rightRef.person) : Promise.resolve(null),
  ])
  const same = Boolean(a && b && a === b)
  const meetings =
    left && right && !same ? findMeetings(left.person.name, right.person.name, left.results.map(toSide), right.results.map(toSide)) : []

  return (
    <article>
      <p className="kicker">Head to head</p>
      <h1 className="page-title">Compare two players</h1>
      <p className="dek">Any two people in the catalogue. Different sports still compare. Shared events are listed when both cards exist.</p>
      <DemoFlag on={players.some((player) => player.isDemo)} />
      <form className="compare-form" action="/compare" method="get">
        <label>
          First player
          <select name="a" defaultValue={a ?? ''}>
            <option value="">Choose</option>
            {sports.map((sport) => (
              <optgroup key={sport} label={sport}>
                {players
                  .filter((player) => player.sport === sport)
                  .map((player) => (
                    <option key={player.id} value={player.href.replace(/^\//, '')}>
                      {player.title}
                      {player.isDemo ? ' (fictional)' : ''}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label>
          Second player
          <select name="b" defaultValue={b ?? ''}>
            <option value="">Choose</option>
            {sports.map((sport) => (
              <optgroup key={sport} label={sport}>
                {players
                  .filter((player) => player.sport === sport)
                  .map((player) => (
                    <option key={player.id} value={player.href.replace(/^\//, '')}>
                      {player.title}
                      {player.isDemo ? ' (fictional)' : ''}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </label>
        <button type="submit">Compare</button>
      </form>
      {same ? <p className="empty">Choose two different players.</p> : null}
      {a && !left ? <p className="empty">The first player is not on a ranking.</p> : null}
      {b && !right ? <p className="empty">The second player is not on a ranking.</p> : null}
      {left && right && !same ? (
        <>
          <div className="compare-grid">
            {[left, right].map((side, index) => {
              const theme = sportTheme(side.category.slug)
              return (
                <Fragment key={side.person.personCode}>
                <section className={`compare-card ${theme.texture}`}>
                  <Portrait
                    name={side.person.name}
                    texture={theme.texture}
                    caption={side.person.isDemo ? 'Fictional plate' : 'Plate'}
                  />
                  <p className="kicker">{side.category.name}</p>
                  <h2>
                    <Link href={`/${side.category.slug}/${side.person.slug}`}>{side.person.name}</Link>
                  </h2>
                  <p className="meta">
                    {[side.person.nationality, ageBandLabel(side.person.age), side.person.isDemo ? 'Fictional demonstration' : null]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {side.row ? (
                    <div className="statline">
                      <div className="stat">
                        <b>{side.row.rank ?? '–'}</b>
                        <span>Rank</span>
                      </div>
                      <div className="stat">
                        {side.row.score == null ? (
                          <b>–</b>
                        ) : (
                          <CountUp value={side.row.score} decimals={2} className="stat-num" />
                        )}
                        <span>Score</span>
                      </div>
                      <div className="stat">
                        <MoveChip label={side.row.movementLabel} movement={side.row.movement} />
                        <span>Movement</span>
                      </div>
                      <div className="stat confidence-stat">
                        <ConfidenceMeter
                          deviation={side.row.ratingDeviation}
                          ratingLow={side.row.ratingLow}
                          ratingHigh={side.row.ratingHigh}
                        />
                      </div>
                    </div>
                  ) : (
                    <p className="empty">Not on the latest ranking.</p>
                  )}
                  {side.row ? (
                    <WhyRanked
                      demo={side.person.isDemo}
                      id={`why-${side.person.personCode}`}
                      heading="h3"
                      input={{
                        movement: side.row.movement,
                        movementLabel: side.row.movementLabel,
                        coverage: side.row.coverage,
                        excludedInputs: side.row.excludedInputs,
                        resultCount: side.row.resultCount,
                        ratingDeviation: side.row.ratingDeviation,
                        ratingLow: side.row.ratingLow,
                        ratingHigh: side.row.ratingHigh,
                        rankLow: side.row.rankLow,
                        rankHigh: side.row.rankHigh,
                        components: side.row.components,
                        results: side.results.map((result) => ({ outcome: result.outcome })),
                      }}
                    />
                  ) : null}
                  <Sparkline values={formSeries(side.results)} />
                  <RatingChart points={side.history} />
                </section>
                {index === 0 ? (
                  <p className="compare-vs" aria-hidden="true">
                    vs
                  </p>
                ) : null}
                </Fragment>
              )
            })}
          </div>
          <section className="section">
            <h2>Shared events</h2>
            {left.category.slug !== right.category.slug ? (
              <p className="meta">These players are ranked in different sports. A meeting appears only when both have a stored card for the same event.</p>
            ) : null}
            {meetings.length === 0 ? (
              <p className="empty">No shared event in the verified results.</p>
            ) : (
              <ul className="results">
                {meetings.map((meeting) => (
                  <li key={meeting.key} className="meeting">
                    <span>{meeting.left}</span>
                    <span className="meeting-event">
                      <strong>{meeting.eventName}</strong>
                      {meeting.eventDate ? ` · ${formatUkDate(meeting.eventDate)}` : null}
                      {' · '}
                      <a href={meeting.sourceUrl}>Source</a>
                      {' · '}
                      {meeting.secondNote}
                    </span>
                    <span>{meeting.right}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </article>
  )
}
