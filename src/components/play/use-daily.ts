'use client'

import { useEffect, useState } from 'react'

import { ukDateISO } from '@/lib/play/clock'
import { buildDaily } from '@/lib/play/daily'
import type { DailySet, PlayBoard } from '@/lib/play/types'

/** Saved with the static copy by npm run export:public. Same rows the server used. */
export const PLAY_BOARDS_URL = '/play-data/boards.json'

export type DailyState<T> = {
  /** UK date the puzzle belongs to. */
  date: string
  value: T
  /** True while today's puzzle is being built from the saved boards. */
  loading: boolean
  /** Set when the saved boards could not be read, so the page shows the puzzle it was built with. */
  stale: boolean
}

/**
 * Daily puzzles roll over on the UK date. The page is rendered once (on the
 * server, or once per static export), so on a later day the browser rebuilds
 * the puzzle from the saved ranking boards with the same seeded rules.
 */
export function useDaily<T>(initialDate: string, initial: T, pick: (set: DailySet) => T): DailyState<T> {
  const [state, setState] = useState<DailyState<T>>({ date: initialDate, value: initial, loading: false, stale: false })

  useEffect(() => {
    const today = ukDateISO()
    if (today === initialDate) return
    let cancelled = false
    // Mark loading from a callback, not synchronously in the effect body.
    Promise.resolve().then(() => {
      if (!cancelled) setState((current) => ({ ...current, loading: true }))
    })
    fetch(PLAY_BOARDS_URL, { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) throw new Error(String(response.status))
        return response.json() as Promise<{ boards: PlayBoard[] }>
      })
      .then((data) => {
        if (cancelled) return
        setState({ date: today, value: pick(buildDaily(data.boards, today)), loading: false, stale: false })
      })
      .catch(() => {
        if (cancelled) return
        setState((current) => ({ ...current, loading: false, stale: true }))
      })
    return () => {
      cancelled = true
    }
    // pick is a plain selector; the effect runs once per page load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDate])

  return state
}
