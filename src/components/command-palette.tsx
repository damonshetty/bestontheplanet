'use client'

import Link from 'next/link'
import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react'

import { matchReason } from '@/components/move-chip'
import { rankSearch, suggestRankings, type CatalogueEntry, type RankedMatch } from '@/lib/search/rank'

function subtitle(entry: CatalogueEntry): string {
  if (entry.kind === 'player') {
    return [entry.sport, entry.nationality, entry.isDemo ? 'fictional demonstration' : null].filter(Boolean).join(' · ')
  }
  if (entry.kind === 'event') {
    return [entry.sport, entry.detail, entry.isDemo ? 'fictional event' : null].filter(Boolean).join(' · ')
  }
  if (entry.kind === 'page') return entry.detail
  return entry.detail === 'Hub' ? 'Hub' : 'Ranking'
}

export function CommandPalette({
  catalogue,
  onClose,
  returnFocus,
}: {
  catalogue: CatalogueEntry[]
  onClose: () => void
  returnFocus: RefObject<HTMLAnchorElement | null>
}) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const dialogRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const titleId = useId()
  const trimmed = query.trim()
  const shown = useMemo<RankedMatch[]>(() => {
    if (!trimmed) {
      return [
        ...suggestRankings(catalogue).map((entry) => ({ entry, score: 0, matchedOn: 'name' as const })),
        ...catalogue
          .filter((entry) => entry.kind === 'page')
          .map((entry) => ({ entry, score: 0, matchedOn: 'name' as const })),
      ]
    }
    return rankSearch(trimmed, catalogue, 8)
  }, [catalogue, trimmed])
  const matches = trimmed ? shown : []
  const index = shown.length === 0 ? 0 : Math.min(active, shown.length - 1)
  const activeId = shown[index] ? `${listId}-opt-${index}` : undefined

  useEffect(() => {
    inputRef.current?.focus()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const returnNode = returnFocus.current
    return () => {
      document.body.style.overflow = previousOverflow
      returnNode?.focus()
    }
  }, [returnFocus])

  useEffect(() => {
    const dialog = dialogRef.current
    const onKey = (event: KeyboardEvent) => {
      const current = Math.min(index, Math.max(0, shown.length - 1))
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        setActive((value) => Math.min(Math.max(0, shown.length - 1), value + 1))
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        setActive((value) => Math.max(0, value - 1))
      } else if (event.key === 'Home') {
        event.preventDefault()
        setActive(0)
      } else if (event.key === 'End') {
        event.preventDefault()
        setActive(Math.max(0, shown.length - 1))
      } else if (event.key === 'Enter' && shown[current]) {
        event.preventDefault()
        document.getElementById(`${listId}-opt-${current}`)?.querySelector('a')?.click()
      } else if (event.key === 'Tab' && dialog) {
        const items = [...dialog.querySelectorAll<HTMLElement>('a, button, input')].filter(
          (element) => !element.hasAttribute('disabled'),
        )
        if (items.length === 0) return
        const first = items[0]
        const last = items[items.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first?.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [index, listId, onClose, shown])

  return (
    <div className="palette" data-palette="">
      <div className="palette-backdrop" onClick={onClose} />
      <div
        ref={dialogRef}
        className="palette-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <p id={titleId} className="kicker">
          Search
        </p>
        <input
          ref={inputRef}
          className="palette-input"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          aria-label="Search players, sports, events and pages"
          placeholder="Try a name, nickname, country, sport or page"
          value={query}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
        />
        <p className="sr-only" aria-live="polite">
          {trimmed ? `${matches.length} matches` : `${shown.length} suggestions`}
        </p>
        <ul id={listId} className="palette-list" role="listbox" aria-label={trimmed ? 'Matches' : 'Rankings and pages'}>
          {shown.length === 0 ? (
            <li className="palette-empty">No matches for “{query}”.</li>
          ) : (
            shown.map((match, itemIndex) => {
              const entry = match.entry
              const tone = entry.href.split('/').filter(Boolean)[0] ?? 'default'
              const reason = trimmed ? matchReason(match.matchedOn) : null
              return (
                <li key={entry.id} id={`${listId}-opt-${itemIndex}`} role="option" aria-selected={itemIndex === index}>
                  <Link
                    href={entry.href}
                    className={`palette-hit texture-${tone}${itemIndex === index ? ' is-active' : ''}`}
                    onMouseEnter={() => setActive(itemIndex)}
                    onClick={onClose}
                  >
                    <span className="palette-tick" aria-hidden="true" />
                    <span className="palette-kind">{entry.kind}</span>
                    <span className="palette-title">{entry.title}</span>
                    <span className="palette-sub">{[subtitle(entry), reason].filter(Boolean).join(' · ')}</span>
                  </Link>
                </li>
              )
            })
          )}
        </ul>
        <div className="palette-foot">
          <span>Arrow keys move · Enter opens · Esc closes</span>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
