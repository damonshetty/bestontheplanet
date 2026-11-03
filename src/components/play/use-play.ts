'use client'

import { useState } from 'react'

import { recordResult, resultForDate } from '@/lib/play/stats'
import type { GameId, GameStats } from '@/lib/play/types'

import { loadDevice, saveDevice, useDevice } from './device'

export function useSoundPreference() {
  const device = useDevice()
  function toggle() {
    saveDevice({ ...loadDevice(), sound: !device.sound })
  }
  return { sound: device.sound, toggle }
}

export function usePlaySession(gameId: GameId, today: string, better: 'higher' | 'lower') {
  const device = useDevice()
  const [started, setStarted] = useState(false)
  const stats: GameStats = device.games[gameId]
  const already = resultForDate(stats, today)

  function toggleSound() {
    saveDevice({ ...loadDevice(), sound: !device.sound })
  }

  function finish(score: number, grid: string) {
    const current = loadDevice()
    const nextStats = recordResult(current.games[gameId], { date: today, score, grid, better })
    saveDevice({ ...current, games: { ...current.games, [gameId]: nextStats } })
  }

  return {
    ready: true,
    sound: device.sound,
    stats,
    already,
    started,
    start: () => setStarted(true),
    finish,
    toggleSound,
  }
}
