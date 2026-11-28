'use client'

import Link from 'next/link'

import { useSearch } from './search-provider'

export function SearchButton() {
  const { openSearch, buttonRef } = useSearch()
  return (
    <Link
      ref={buttonRef}
      href="/search"
      className="search-launch"
      data-search-open=""
      onClick={(event) => {
        event.preventDefault()
        openSearch()
      }}
    >
      <span>Find</span>
      <span className="sr-only"> a player, sport or event. </span>
      <kbd>Ctrl K</kbd>
    </Link>
  )
}
