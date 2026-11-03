'use client'

import { useSyncExternalStore } from 'react'

import { emptyDevice, parseDevice } from '@/lib/play/stats'
import type { DevicePlay } from '@/lib/play/types'

const KEY = 'botp-play-v1'
const EMPTY = emptyDevice()

let cachedRaw: string | null | undefined
let cached: DevicePlay = EMPTY

export function loadDevice(): DevicePlay {
  if (typeof window === 'undefined') return EMPTY
  let raw: string | null = null
  try {
    raw = window.localStorage.getItem(KEY)
  } catch {
    return EMPTY
  }
  if (raw === cachedRaw) return cached
  cachedRaw = raw
  if (!raw) {
    cached = EMPTY
    return cached
  }
  try {
    cached = parseDevice(JSON.parse(raw) as unknown)
  } catch {
    cached = EMPTY
  }
  return cached
}

export function saveDevice(device: DevicePlay): void {
  try {
    const raw = JSON.stringify(device)
    window.localStorage.setItem(KEY, raw)
    cachedRaw = raw
    cached = device
    window.dispatchEvent(new Event('botp-play'))
  } catch {
    // The puzzle still finishes if the browser refuses storage.
  }
}

function subscribe(onStoreChange: () => void): () => void {
  const notify = () => onStoreChange()
  window.addEventListener('botp-play', notify)
  window.addEventListener('storage', notify)
  return () => {
    window.removeEventListener('botp-play', notify)
    window.removeEventListener('storage', notify)
  }
}

export function useDevice(): DevicePlay {
  return useSyncExternalStore(subscribe, loadDevice, () => EMPTY)
}
