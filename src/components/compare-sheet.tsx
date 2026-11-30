import Link from 'next/link'
import type { ReactNode } from 'react'

import { CompareChart } from '@/components/compare-chart'
import { CompareCopy } from '@/components/compare-copy'
import { ConfidenceMeter } from '@/components/confidence-meter'
import type { CompareSheetData } from '@/lib/compare/sheet'
import { formatUkDate } from '@/lib/format'

function recordText(leftWins: number, draws: number, rightWins: number): string {
  return `${leftWins}–${draws}–${rightWins}`
}

/**
 * Everything on the compare page that depends on the picked players. Plain
 * markup with no server imports, so the static copy can render the same sheet
 * in the browser. The server passes its forecast section as `forecast`.
 */
export function CompareSheet({ data, forecast }: { data: CompareSheetData; forecast?: ReactNode }) {
  const { players, selection, missing, stats, records, meetings } = data
  const loaded = data
  const cell = (row: string, column: string) => records.find((entry) => entry.row === row && entry.column === column)
  return (
    <>
      {players.length >= 2 ? (
        <p className="share-row">
          <span>Share this comparison</span>
          <code>{loaded.sharePath}</code>
          <CompareCopy path={loaded.sharePath} />
        </p>
      ) : null}
      <p>
        Search adds a player. Each sport ranking lists everyone, so this page does not print the full list
        four times.
      </p>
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
          {forecast}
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
    </>
  )
}
