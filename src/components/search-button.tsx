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
      <span>Search</span>
      <kbd>Ctrl K</kbd>
    </Link>
  )
}
