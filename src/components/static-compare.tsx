'use client'

import { useEffect, useState } from 'react'

import { CompareFinder } from '@/components/compare-finder'
import { CompareSheet } from '@/components/compare-sheet'
import { parseCompareSearch, type CompareSearchParams } from '@/lib/compare/refs'
import { assembleComparison, compareDataPath, type ComparePlayerData, type CompareSheetData } from '@/lib/compare/sheet'

const EMPTY = assembleComparison({ refs: [], invalid: [], overflow: false, source: 'empty' }, [])

function readSearch(search: string): CompareSearchParams {
  const params = new URLSearchParams(search)
  const all = (key: string) => {
    const values = params.getAll(key)
    return values.length > 0 ? values : undefined
  }
  return { p: all('p'), a: all('a'), b: all('b'), c: all('c'), d: all('d') }
}

async function fetchPlayer(category: string, person: string): Promise<ComparePlayerData | null> {
  try {
    const response = await fetch(compareDataPath(category, person))
    if (!response.ok) return null
    const type = response.headers.get('content-type') || ''
    if (!type.includes('json')) return null
    return (await response.json()) as ComparePlayerData
  } catch {
    return null
  }
}

/**
 * Compare on the static copy. Every /compare?p=… address gets the same saved
 * HTML, so the picks are read from the address here and each player's saved
 * JSON is fetched. The sheet is the same component the server renders.
 */
export function StaticCompare() {
  const [data, setData] = useState<CompareSheetData>(EMPTY)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const selection = parseCompareSearch(readSearch(window.location.search))
    if (selection.refs.length === 0 && selection.invalid.length === 0) return
    let cancelled = false
    Promise.resolve().then(() => {
      if (!cancelled) setLoading(true)
    })
    Promise.all(selection.refs.map((ref) => fetchPlayer(ref.category, ref.person))).then((found) => {
      if (cancelled) return
      setData(assembleComparison(selection, found))
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const selected = [
    ...data.players.map((player) => ({ key: player.ref.key, name: player.name, stroke: player.stroke })),
    ...data.missing.map((key) => ({ key, name: key, stroke: '#cfc4b4', missing: true })),
  ]

  return (
    <>
      <CompareFinder selected={selected} />
      {loading ? (
        <p className="meta" role="status">
          Loading the players…
        </p>
      ) : (
        <CompareSheet data={data} />
      )}
    </>
  )
}
