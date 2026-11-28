'use client'

import Link from 'next/link'
import { useLayoutEffect, useMemo, useState } from 'react'

import { AGE_BANDS, type AgeBandId } from '@/lib/age'
import type { BoardRow } from '@/lib/data'
import { applyRankingFilters, FORM_FILTERS, type FormFilterId, type RankingFilters } from '@/lib/filters'
import { previousRankFromMovement } from '@/lib/scoring/movement'

import { ConfidenceMeter } from './confidence-meter'
import { MoveChip } from './move-chip'
import { Sparkline } from './motion'

function listStatus(shown: number, onPage: number, listTotal: number | undefined, fromPlace: number): string {
  if (listTotal != null && listTotal > onPage) {
    const toPlace = onPage === 0 ? fromPlace : fromPlace + onPage - 1
    return `Showing ${shown} of ${onPage} on this page, places ${fromPlace}–${toPlace} of ${listTotal}. Filters apply to this page only.`
  }
  return `Showing ${shown} of ${onPage}. The number one card above stays the unfiltered leader.`
}

function shiftsFor(rows: BoardRow[]): Map<string, number> {
  const placed = rows.map((row, index) => ({
    row,
    index,
    previous: previousRankFromMovement(row.rank, row.movement, row.movementLabel),
  }))
  const oldOrder = [...placed].sort((a, b) => {
    const ar = a.previous ?? 1000 + a.index
    const br = b.previous ?? 1000 + b.index
    return ar - br || a.index - b.index
  })
  const oldIndex = new Map(oldOrder.map((item, index) => [item.row.personCode, index]))
  const shifts = new Map<string, number>()
  for (const item of placed) {
    if (item.previous == null) continue
    const previous = oldIndex.get(item.row.personCode)
    if (previous == null || previous === item.index) continue
    shifts.set(item.row.personCode, previous - item.index)
  }
  return shifts
}

export function RankingBoard({
  rows,
  category,
  listTotal,
  fromPlace,
}: {
  rows: BoardRow[]
  category: string
  /** Full ranking length when this board is one page of it. */
  listTotal?: number
  /** First place number on this page. Defaults to the first row's rank. */
  fromPlace?: number
}) {
  const [country, setCountry] = useState('')
  const [band, setBand] = useState<'' | AgeBandId>('')
  const [form, setForm] = useState<'' | FormFilterId>('')
  const filters: RankingFilters = { country, ageBand: band, form }
  const countries = useMemo(
    () => [...new Set(rows.map((row) => row.nationality).filter((value): value is string => Boolean(value)))].sort(),
    [rows],
  )
  const shown = applyRankingFilters(rows, filters)
  const shifts = useMemo(() => shiftsFor(rows), [rows])

  useLayoutEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) return
    const items = [...document.querySelectorAll<HTMLElement>('[data-shift]')]
    const moving = items.filter((item) => Number(item.dataset.shift || 0) !== 0)
    for (const item of moving) {
      const shift = Number(item.dataset.shift || 0)
      item.style.transform = `translate3d(0, ${shift * item.offsetHeight}px, 0)`
    }
    const frame = requestAnimationFrame(() => {
      for (const item of moving) {
        item.style.transition = 'transform 720ms cubic-bezier(.16, 1, .3, 1)'
        item.style.transform = 'translate3d(0, 0, 0)'
        item.addEventListener(
          'transitionend',
          () => {
            item.style.transition = ''
            item.style.transform = ''
          },
          { once: true },
        )
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  return (
    <div>
      <form className="filters">
        <fieldset>
          <legend>{listTotal != null && listTotal > rows.length ? 'Filter this page' : 'Filter this ranking'}</legend>
          <label>
            Country
            <select value={country} onChange={(event) => setCountry(event.target.value)}>
              <option value="">All countries</option>
              {countries.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Age band
            <select value={band} onChange={(event) => setBand(event.target.value as '' | AgeBandId)}>
              <option value="">All ages</option>
              {AGE_BANDS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Form
            <select value={form} onChange={(event) => setForm(event.target.value as '' | FormFilterId)}>
              <option value="">Any movement</option>
              {FORM_FILTERS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          {country || band || form ? (
            <button
              type="button"
              onClick={() => {
                setCountry('')
                setBand('')
                setForm('')
              }}
            >
              Clear filters
            </button>
          ) : null}
        </fieldset>
      </form>
      <p className="meta" aria-live="polite">
        {listStatus(shown.length, rows.length, listTotal, fromPlace ?? rows[0]?.rank ?? 1)}
      </p>
      {shown.length === 0 ? (
        <p className="empty">Nobody in this ranking matches those filters.</p>
      ) : (
        <>
          <div className="rank-head" aria-hidden="true">
            <span>Place</span>
            <span>Player</span>
            <span>Form</span>
            <span>
              Score<span className="sr-only"> and confidence</span>
            </span>
            <span>Week</span>
          </div>
          <ol className="ranking">
            {shown.map((row) => {
            const range =
                row.rankLow != null && row.rankHigh != null && row.rankLow !== row.rankHigh
                  ? `Places ${row.rankLow}–${row.rankHigh} overlap`
                  : null
              const shift = shifts.get(row.personCode) ?? 0
              return (
                <li key={row.personCode}>
                  <Link
                    href={`/${category}/${row.slug}`}
                    className="rank-row"
                    data-shift={shift === 0 ? undefined : String(shift)}
                  >
                    <span className="rank">{row.rank}</span>
                    <span className="who">
                      <span className="name">
                        {row.name}
                        {row.isDemo ? <span className="demo-pill">Fictional</span> : null}
                      </span>
                      <span className="range">{[row.nationality, range].filter(Boolean).join(' · ')}</span>
                      {row.coverage < 0.999 ? (
                        <span
                          className="inputs-note"
                          title="A listed input was missing. The other weights were rescaled. Nothing was stored as zero."
                        >
                          Some inputs left out
                        </span>
                      ) : null}
                    </span>
                    <span className="spark-slot">
                      <Sparkline values={row.form} />
                    </span>
                    <span className="score">
                      <span>{row.score == null ? '–' : row.score.toFixed(2)}</span>
                      <ConfidenceMeter deviation={row.ratingDeviation} compact />
                    </span>
                    <MoveChip label={row.movementLabel} movement={row.movement} />
                  </Link>
                </li>
              )
            })}
          </ol>
        </>
      )}
    </div>
  )
}
