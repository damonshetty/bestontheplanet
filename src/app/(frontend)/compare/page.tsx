import type { Metadata } from 'next'
import Link from 'next/link'

import { ConfidenceMeter } from '@/components/confidence-meter'

import { CompareChart } from '@/components/compare-chart'
import { CompareCopy } from '@/components/compare-copy'
import { CompareFinder } from '@/components/compare-finder'
import { DemoFlag } from '@/components/shell'
import { loadComparison, type LoadedPlayer } from '@/lib/compare/load'
import type { CompareSearchParams } from '@/lib/compare/refs'
import { formatUkDate } from '@/lib/format'
import { pageMetadata } from '@/lib/seo'
import { forecastsPublic } from '@/lib/settings'
import { absoluteUrl } from '@/lib/site'

type Args = { searchParams: Promise<CompareSearchParams> }

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

function recordText(leftWins: number, draws: number, rightWins: number): string {
  return `${leftWins}–${draws}–${rightWins}`
}

export async function generateMetadata({ searchParams }: Args): Promise<Metadata> {
  const loaded = await loadComparison(await searchParams)
  const names = loaded.players.map((player) => player.name)
  const title = names.length >= 2 ? names.join(' vs ') : 'Compare players'
  const description =
    names.length >= 2
      ? `Current form, rating bands and a draft forecast for ${names.join(', ')}.`
      : 'Compare two to four players on current form, rating bands and head-to-head records.'
  const meta = pageMetadata({ title, description, path: loaded.sharePath, indexable: false })
  const image = absoluteUrl(loaded.ogPath)
  return {
    ...meta,
    openGraph: {
      ...meta.openGraph,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: { card: 'summary_large_image', images: [image] },
  }
}

function slotValue(players: LoadedPlayer[], index: number): string {
  return players[index]?.ref.key ?? ''
}

export default async function ComparePage({ searchParams }: Args) {
  const loaded = await loadComparison(await searchParams)
  const { players, catalogue, selection, missing, stats, records, meetings, forecast } = loaded
  const sports = [...new Set(catalogue.map((player) => player.sport).filter((sport): sport is string => Boolean(sport)))]
  const cell = (row: string, column: string) => records.find((entry) => entry.row === row && entry.column === column)
  const selected = [
    ...players.map((player) => ({ key: player.ref.key, name: player.name, stroke: player.stroke })),
    ...missing.map((key) => ({ key, name: key, stroke: '#cfc4b4', missing: true })),
  ]

  return (
    <article>
      <p className="kicker">Head to head</p>
      <h1 className="page-title">Compare players</h1>
      <p className="dek">Two to four players. The address is the comparison, so the same link opens the same sheet.</p>
      <DemoFlag on={players.some((player) => player.isDemo) || catalogue.some((player) => player.isDemo)} />
      <CompareFinder catalogue={catalogue} selected={selected} />
      {players.length >= 2 ? (
        <p className="share-row">
          <span>Share this comparison</span>
          <code>{loaded.sharePath}</code>
          <CompareCopy path={loaded.sharePath} />
        </p>
      ) : null}
      <details className="compare-fallback">
        <summary>Choose from the full list</summary>
        <form className="compare-form" action="/compare" method="get">
          {[0, 1, 2, 3].map((index) => (
            <label key={index}>
              Player {index + 1}
              <select name="p" defaultValue={slotValue(players, index)}>
                <option value="">None</option>
                {sports.map((sport) => (
                  <optgroup key={sport} label={sport}>
                    {catalogue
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
          ))}
          <button type="submit">Compare</button>
        </form>
      </details>
      {selection.overflow ? <p className="empty">A comparison holds four players. Later names were left out.</p> : null}
      {selection.invalid.length > 0 ? <p className="empty">Could not read {selection.invalid.join(', ')}.</p> : null}
      {missing.map((key) => (
        <p key={key} className="empty">
          {key} is not on a ranking.
        </p>
      ))}
      {players.length === 1 ? <p className="empty">Add another player.</p> : null}
      {players.length === 0 ? <p className="empty">Add two players to compare.</p> : null}
      {players.length >= 2 ? (
        <>
          <section className="section">
            <h2>Rating</h2>
            <CompareChart
              series={players.map((player) => ({
                key: player.ref.key,
                name: player.name,
                stroke: player.stroke,
                dash: player.dash,
                points: player.history,
              }))}
            />
          </section>
          <section className="section">
            <h2>Current form</h2>
            <div className="scroll-x">
              <table className="stat-table">
                <caption className="sr-only">Best value in each row is marked</caption>
                <thead>
                  <tr>
                    <th scope="col">Stat</th>
                    {players.map((player) => (
                      <th key={player.ref.key} scope="col" style={{ color: player.stroke }}>
                        <Link href={`/${player.categorySlug}/${player.ref.person}`}>{player.name}</Link>
                        <span className="stat-sport">{player.categoryName}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {stats.map((row) => (
                    <tr key={row.id}>
                      <th scope="row">
                        {row.label}
                        <span className="stat-note">{row.note}</span>
                      </th>
                      {row.cells.map((entry) => {
                        const best = row.best.includes(entry.key)
                        return (
                          <td key={entry.key} className={best ? 'is-best' : undefined}>
                            {entry.text}
                            {best ? <span className="sr-only"> best</span> : null}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                  <tr className="confidence-row">
                    <th scope="row">
                      How sure we are
                      <span className="stat-note">Fewer recent results, less certainty</span>
                    </th>
                    {players.map((player) => (
                      <td key={player.ref.key}>
                        <ConfidenceMeter deviation={player.deviation} ratingLow={player.ratingLow} ratingHigh={player.ratingHigh} />
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
          <section className="section">
            <h2>Head to head</h2>
            <p className="meta">Each cell is the row player’s wins, draws and losses against the column player. A shared event counts only when a result or two finishing positions can be compared.</p>
            <div className="scroll-x">
              <table className="stat-table records">
                <caption className="sr-only">Wins, draws and losses between the selected players</caption>
                <thead>
                  <tr>
                    <th scope="col">Player</th>
                    {players.map((player) => (
                      <th key={player.ref.key} scope="col" style={{ color: player.stroke }}>
                        {player.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {players.map((row) => (
                    <tr key={row.ref.key}>
                      <th scope="row" style={{ color: row.stroke }}>
                        {row.name}
                      </th>
                      {players.map((column) => {
                        if (row.ref.key === column.ref.key) return <td key={column.ref.key}>—</td>
                        const record = cell(row.ref.key, column.ref.key)
                        const text = record ? recordText(record.leftWins, record.draws, record.rightWins) : '0–0–0'
                        return (
                          <td key={column.ref.key}>
                            <span className="sr-only">
                              {row.name} against {column.name}: {record?.leftWins ?? 0} wins, {record?.draws ?? 0} draws, {record?.rightWins ?? 0} losses.{' '}
                            </span>
                            <span aria-hidden="true">{text}</span>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          {forecastsPublic() ? (
          <section className="section">
            <h2>{forecast.kind === 'order' ? 'Predicted order' : forecast.kind === 'match' ? 'Win probability' : 'Forecast'}</h2>
            {players.some((player) => player.isDemo) ? (
              <p className="meta">These names are fictional. The figures demonstrate the draft method.</p>
            ) : null}
            {forecast.kind === 'unavailable' ? <p className="empty">{forecast.reason}</p> : null}
            {forecast.kind === 'match' ? (
              <ul className="forecast-list">
                {forecast.outcomes.map((outcome) => {
                  const player = players.find((entry) => entry.personCode === outcome.personId)
                  return (
                    <li key={outcome.personId}>
                      <span className="forecast-name" style={{ color: player?.stroke }}>
                        {outcome.name}
                      </span>
                      <span className="forecast-pct">{percent(outcome.probability)}</span>
                      <span className="forecast-bar" aria-hidden="true">
                        <span style={{ width: percent(outcome.probability), background: player?.stroke ?? 'var(--brass)' }} />
                      </span>
                    </li>
                  )
                })}
                {forecast.draw != null && forecast.draw > 0 ? (
                  <li>
                    <span className="forecast-name">Draw</span>
                    <span className="forecast-pct">{percent(forecast.draw)}</span>
                    <span className="forecast-bar" aria-hidden="true">
                      <span style={{ width: percent(forecast.draw), background: 'var(--brass)' }} />
                    </span>
                  </li>
                ) : null}
              </ul>
            ) : null}
            {forecast.kind === 'order' ? (
              <ol className="finish-order">
                {forecast.places.map((place) => {
                  const player = players.find((entry) => entry.personCode === place.personId)
                  return (
                    <li key={place.personId}>
                      <span className="place">{place.place}</span>
                      <span style={{ color: player?.stroke }}>{place.name}</span>
                      <span className="forecast-pct">{percent(place.winProbability)} chance of first</span>
                    </li>
                  )
                })}
              </ol>
            ) : null}
            {forecast.kind !== 'unavailable' ? (
              <p className="meta">
                Ratings use verified results through {players[0]?.asOf ? formatUkDate(players[0].asOf) : 'the latest snapshot'}. A wider deviation pulls a probability toward even.
              </p>
            ) : null}
          </section>
          ) : null}
          <section className="section">
            <h2>Shared events</h2>
            {meetings.length === 0 ? (
              <p className="empty">No shared event in the verified results.</p>
            ) : (
              <ul className="results">
                {meetings.map((meeting) => (
                  <li key={`${meeting.leftName}-${meeting.rightName}-${meeting.key}`} className="meeting">
                    <span>{meeting.left}</span>
                    <span className="meeting-event">
                      <strong>{meeting.eventName}</strong>
                      {meeting.eventDate ? ` · ${formatUkDate(meeting.eventDate)}` : null}
                      {' · '}
                      <a href={meeting.sourceUrl}>Source</a>
                      {' · '}
                      {meeting.leftName} / {meeting.rightName}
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
