'use client'

import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'

import {
  clearedResultQuery,
  DEFAULT_RESULT_QUERY,
  filtersActive,
  formatLabel,
  PAGE_SIZES,
  resolveResultQuery,
  resultFilterOptions,
  resultWindow,
  rowOutcome,
  rowStatus,
  serializeResultQuery,
  sportLabel,
  withResultQuery,
  type ForecastSport,
  type PageSize,
  type ResultQuery,
  type ResultRow,
} from '@/lib/forecasts/results-table'
import { formatUkDate } from '@/lib/format'

function probabilityText(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

function countText(value: number): string {
  return value.toLocaleString('en-GB')
}

function writeQuery(query: ResultQuery) {
  const search = serializeResultQuery(query)
  const url = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`
  if (url !== current) window.history.pushState(null, '', url)
}

function ForecastResultsView({
  rows,
  query,
  onChange,
  onTeam,
  team,
  sport,
}: {
  rows: readonly ResultRow[]
  query: ResultQuery
  onChange: (patch: Partial<ResultQuery>) => void
  onTeam: (value: string) => void
  team: string
  sport?: ForecastSport
}) {
  const options = resultFilterOptions(rows, sport || query.sport)
  const sideLabel = sport === 'chess' ? 'Player' : 'Team'
  const window = resultWindow(rows, query)
  const statusText =
    window.total === 0
      ? 'No forecasts match these filters. 0 of 0.'
      : `${countText(window.from)}–${countText(window.to)} of ${countText(window.total)}`
  return (
    <>
      <form className="filters forecast-filters" aria-controls="forecast-results" onSubmit={(event) => event.preventDefault()}>
        <fieldset>
          <legend>Filter forecasts</legend>
          {sport ? null : (
            <label htmlFor="forecast-sport">
              Sport
              <select id="forecast-sport" value={query.sport} onChange={(event) => onChange({ sport: event.target.value })}>
                <option value="">All sports</option>
                {options.sports.map((item) => (
                  <option key={item} value={item}>
                    {sportLabel(item)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label htmlFor="forecast-comp">
            Competition
            <select id="forecast-comp" value={query.comp} onChange={(event) => onChange({ comp: event.target.value })}>
              <option value="">All competitions</option>
              {options.competitions.map((competition) => (
                <option key={competition} value={competition}>
                  {competition}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="forecast-team">
            {sideLabel}
            <input
              id="forecast-team"
              type="search"
              value={team}
              autoComplete="off"
              onChange={(event) => onTeam(event.target.value)}
            />
          </label>
          <label htmlFor="forecast-from">
            From
            <input id="forecast-from" type="date" value={query.from} onChange={(event) => onChange({ from: event.target.value })} />
          </label>
          <label htmlFor="forecast-to">
            To
            <input id="forecast-to" type="date" value={query.to} onChange={(event) => onChange({ to: event.target.value })} />
          </label>
          <label htmlFor="forecast-status">
            Status
            <select id="forecast-status" value={query.status} onChange={(event) => onChange({ status: event.target.value as ResultQuery['status'] })}>
              <option value="">All statuses</option>
              {options.statuses.map((status) => (
                <option key={status} value={status}>
                  {status === 'scheduled' ? 'Scheduled' : 'Completed'}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="forecast-outcome">
            Outcome
            <select
              id="forecast-outcome"
              value={query.outcome}
              disabled={query.status === 'scheduled'}
              aria-describedby="forecast-outcome-hint"
              onChange={(event) => onChange({ outcome: event.target.value as ResultQuery['outcome'] })}
            >
              <option value="">All outcomes</option>
              {options.outcomes.map((outcome) => (
                <option key={outcome} value={outcome}>
                  {outcome === 'hit' ? 'Hit' : 'Miss'}
                </option>
              ))}
            </select>
            <span className="forecast-hint" id="forecast-outcome-hint">
              For completed matches. A hit means the favourite was right.
            </span>
          </label>
          <button type="button" onClick={() => onChange(clearedResultQuery(query))} disabled={!filtersActive(query)}>
            Clear filters
          </button>
        </fieldset>
      </form>

      <nav className="rank-pager forecast-pager" aria-label="Forecast result pages">
        <p className="forecast-count" role="status">
          {statusText}
        </p>
        <label htmlFor="forecast-page-size">
          Rows per page
          <select
            id="forecast-page-size"
            value={query.size}
            onChange={(event) => onChange({ size: Number(event.target.value) as PageSize })}
          >
            {PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
        <p className="rank-pager-links">
          <button type="button" onClick={() => onChange({ page: window.page - 1 })} disabled={window.page <= 1}>
            Previous
          </button>
          {Array.from({ length: window.pages }, (_, index) => {
            const number = index + 1
            const current = number === window.page
            return (
              <button key={number} type="button" aria-current={current ? 'page' : undefined} onClick={() => onChange({ page: number })}>
                {number}
                <span className="sr-only">{current ? ', current results page' : ', results page'}</span>
              </button>
            )
          })}
          <button type="button" onClick={() => onChange({ page: window.page + 1 })} disabled={window.page >= window.pages}>
            Next
          </button>
        </p>
      </nav>

      <div className="scroll-x">
        <table className="stat-table" id="forecast-results">
          <caption>
            {sport === 'chess'
              ? 'Win, draw and loss probability for each locked chess game. Probabilities only.'
              : 'Win probability for each side. A Test can also be drawn; this model does not score a draw, so a drawn Test is not in the hit rate.'}
          </caption>
          <thead>
            <tr>
              <th scope="col">Starts (UK date)</th>
              <th scope="col">Match</th>
              <th scope="col">Format</th>
              <th scope="col">Model probability</th>
              <th scope="col">Model</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {window.rows.length === 0 ? (
              <tr>
                <td colSpan={6}>No forecasts match these filters.</td>
              </tr>
            ) : (
              window.rows.map((row) => {
                const outcome = rowOutcome(row)
                const status = rowStatus(row)
                const statusLabel =
                  status === 'scheduled'
                    ? 'Scheduled'
                    : outcome === 'hit'
                      ? 'Completed: hit'
                      : outcome === 'miss'
                        ? 'Completed: miss'
                        : 'Completed: drawn, not scored'
                return (
                  <tr key={row.id}>
                    <td>{formatUkDate(row.startsAt)}</td>
                    <th scope="row">
                      {row.fixture}
                      <div className="meta">
                        {sportLabel(row.sport)} · {row.competition}
                      </div>
                      {row.venue ? <div className="meta">{row.venue}</div> : null}
                    </th>
                    <td>{formatLabel(row.format, row.sport)}</td>
                    <td>
                      {row.probabilities.map((item) => (
                        <div key={item.id}>
                          {item.id} {probabilityText(item.probability)}
                        </div>
                      ))}
                    </td>
                    <td>{row.modelVersion}</td>
                    <td>{statusLabel}</td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}

function ForecastResultsClient({ rows, sport }: { rows: readonly ResultRow[]; sport?: ForecastSport }) {
  const searchParams = useSearchParams()
  const searchKey = searchParams.toString()
  // The first render matches the saved HTML. The effect then reads the address,
  // which is what a static file can see: the server that saved it had no query.
  const [query, setQuery] = useState(() => (sport ? { ...DEFAULT_RESULT_QUERY, sport } : DEFAULT_RESULT_QUERY))
  const [team, setTeam] = useState('')
  const teamTimer = useRef<number | null>(null)

  const commit = useCallback(
    (patch: Partial<ResultQuery>) => {
      const drafted = withResultQuery(query, sport ? { ...patch, sport } : patch)
      const next = resolveResultQuery(serializeResultQuery(drafted), rows, sport ?? '')
      writeQuery(sport ? { ...next, sport: '' } : next)
      setQuery(next)
      setTeam(next.team)
    },
    [query, rows, sport],
  )

  useEffect(() => {
    const applyLocation = () => {
      if (teamTimer.current != null) window.clearTimeout(teamTimer.current)
      const next = resolveResultQuery(window.location.search, rows, sport ?? '')
      setQuery(next)
      setTeam(next.team)
    }
    applyLocation()
    window.addEventListener('popstate', applyLocation)
    return () => window.removeEventListener('popstate', applyLocation)
  }, [rows, searchKey, sport])

  function onTeam(value: string) {
    setTeam(value)
    if (teamTimer.current != null) window.clearTimeout(teamTimer.current)
    teamTimer.current = window.setTimeout(() => commit({ team: value }), 300)
  }

  return <ForecastResultsView rows={rows} query={query} onChange={commit} onTeam={onTeam} team={team} sport={sport} />
}

/** Filters, pages and the locked-forecast table. The address is read in the browser. */
export function ForecastResults({ rows, sport }: { rows: readonly ResultRow[]; sport?: ForecastSport }) {
  return (
    <Suspense fallback={<p className="meta">Loading the forecast table…</p>}>
      <ForecastResultsClient rows={rows} sport={sport} />
    </Suspense>
  )
}
