'use client'

import { usePathname } from 'next/navigation'
import { createContext, useContext, useEffect, useMemo, useRef, useState, type RefObject } from 'react'

import type { CatalogueEntry } from '@/lib/search/rank'

import { CommandPalette } from './command-palette'

type SearchContextValue = {
  openSearch: () => void
  catalogue: CatalogueEntry[]
  buttonRef: RefObject<HTMLAnchorElement | null>
}

const SearchContext = createContext<SearchContextValue | null>(null)

export function useSearch(): SearchContextValue {
  const value = useContext(SearchContext)
  if (!value) throw new Error('Search is only available inside the site shell.')
  return value
}

export function SearchProvider({
  catalogue,
  children,
}: {
  catalogue: CatalogueEntry[]
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const [openPath, setOpenPath] = useState<string | null>(null)
  const open = openPath === pathname
  const buttonRef = useRef<HTMLAnchorElement>(null)
  const value = useMemo(
    () => ({ openSearch: () => setOpenPath(pathname), catalogue, buttonRef }),
    [catalogue, pathname],
  )

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpenPath(pathname)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pathname])

  return (
    <SearchContext.Provider value={value}>
      {children}
      {open ? <CommandPalette catalogue={catalogue} onClose={() => setOpenPath(null)} returnFocus={buttonRef} /> : null}
    </SearchContext.Provider>
  )
}
