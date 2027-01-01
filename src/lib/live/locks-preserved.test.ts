import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

type LockFile = {
  predictions: Array<{ id: string }>
  evaluations: Array<{ id: string }>
}

function byId<T extends { id: string }>(rows: T[]): Map<string, string> {
  return new Map(rows.map((row) => [row.id, JSON.stringify(row)]))
}

describe('locks frozen before the Glicko-2 promotion', () => {
  it('keeps every existing locked probability, lock time and scored result byte-for-byte', () => {
    const frozen = JSON.parse(readFileSync('data/live/locks-before-glicko-promotion.json', 'utf8')) as LockFile
    const track = JSON.parse(readFileSync('data/live/track.json', 'utf8')) as LockFile
    expect(frozen.predictions.length).toBeGreaterThan(0)
    expect(frozen.evaluations.length).toBeGreaterThan(0)

    const predictions = byId(track.predictions)
    for (const row of frozen.predictions) {
      expect(predictions.get(row.id), row.id).toBe(JSON.stringify(row))
    }

    const evaluations = byId(track.evaluations)
    for (const row of frozen.evaluations) {
      expect(evaluations.get(row.id), row.id).toBe(JSON.stringify(row))
    }
  })

  it('leaves past locks on the champion that wrote them', () => {
    const frozen = JSON.parse(readFileSync('data/live/locks-before-glicko-promotion.json', 'utf8')) as {
      predictions: Array<{ modelId: string }>
    }
    const labels = new Set(frozen.predictions.map((row) => row.modelId))
    expect(labels.has('cricket-0.2.0-draft')).toBe(true)
    expect(labels.has('chess-0.3.0-draft')).toBe(true)
    expect(labels.has('cricket-0.3.0-draft')).toBe(false)
    expect(labels.has('chess-0.4.0-draft')).toBe(false)
  })
})
