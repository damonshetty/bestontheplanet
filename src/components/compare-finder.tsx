'use client'

import Link from 'next/link'
import { useId, useState } from 'react'

import { matchReason } from '@/components/move-chip'
import { useSearch } from '@/components/search-provider'
import { compareHref, type PlayerRef } from '@/lib/compare/refs'
import { rankSearch, type CatalogueEntry } from '@/lib/search/rank'

function refOf(entry: CatalogueEntry): PlayerRef | null {
  const raw = entry.href.replace(/^\//, '')
  const slash = raw.indexOf('/')
  if (slash <= 0) return null
  return { category: raw.slice(0, slash), person: raw.slice(slash + 1), key: raw }
}

export function CompareFinder({
  selected,
}: {
  selected: { key: string; name: string; stroke: string; missing?: boolean }[]
}) {
  const catalogue = useSearch().catalogue.filter((entry) => entry.kind === 'player')
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listId = useId()
  const trimmed = query.trim()
  const taken = new Set(selected.map((player) => player.key))
  const matches = trimmed
    ? rankSearch(trimmed, catalogue, 8).filter((match) => {
        const ref = refOf(match.entry)
        return ref != null && !taken.has(ref.key)
      })
    : []
  const index = matches.length === 0 ? 0 : Math.min(active, matches.length - 1)
  const full = selected.length >= 4

  function without(key: string): string {
    return compareHref(
      selected
        .filter((player) => player.key !== key)
        .map((player) => {
          const slash = player.key.indexOf('/')
          return { category: player.key.slice(0, slash), person: player.key.slice(slash + 1) }
        }),
    )
  }

  return (
    <div className="compare-finder">
      <ul className="compare-roster">
        {selected.map((player) => (
          <li key={player.key} className="compare-person" style={{ borderLeftColor: player.stroke }}>
            <span style={{ color: player.stroke }}>{player.missing ? 'Not on a ranking' : player.name}</span>
            <Link href={without(player.key)}>
              Remove<span className="sr-only"> {player.name}</span>
            </Link>
          </li>
        ))}
      </ul>
      <label htmlFor={`${listId}-input`}>
        Find a player to add
        <input
          id={`${listId}-input`}
          className="compare-query"
          role="combobox"
          aria-expanded={matches.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={matches[index] ? `${listId}-opt-${index}` : undefined}
          value={query}
          disabled={full}
          placeholder={full ? 'Four players is the limit' : 'Name, nickname, country or sport'}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault()
              setActive((value) => Math.min(matches.length - 1, value + 1))
            } else if (event.key === 'ArrowUp') {
              event.preventDefault()
              setActive((value) => Math.max(0, value - 1))
            } else if (event.key === 'Escape') {
              setQuery('')
            } else if (event.key === 'Enter' && matches[index]) {
              event.preventDefault()
              document.getElementById(`${listId}-opt-${index}`)?.querySelector('a')?.click()
            }
          }}
        />
      </label>
      {trimmed && matches.length === 0 ? <p className="empty">No further player matches that.</p> : null}
      {matches.length > 0 ? (
        <ul id={listId} className="compare-suggest" role="listbox">
          {matches.map((match, option) => {
            const ref = refOf(match.entry)
            if (!ref) return null
            const reason = matchReason(match.matchedOn)
            const href = compareHref([
              ...selected.map((player) => {
                const slash = player.key.indexOf('/')
                return { category: player.key.slice(0, slash), person: player.key.slice(slash + 1) }
              }),
              ref,
            ])
            return (
              <li key={match.entry.id} role="presentation">
                <a id={`${listId}-opt-${option}`} role="option" aria-selected={option === index} href={href} className={option === index ? 'is-active' : undefined}>
                  <strong>{match.entry.title}</strong>
                  <span>
                    {[match.entry.sport, match.entry.nationality, match.entry.isDemo ? 'fictional' : null, reason].filter(Boolean).join(' · ')}
                  </span>
                </a>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
