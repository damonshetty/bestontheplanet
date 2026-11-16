import { describe, expect, it } from 'vitest'

import changelog from '../../data/changelog.json'
import { changelogIsThin, loadChangelog } from './changelog'

describe('loadChangelog', () => {
  it('loads the seeded file, newest first, with real ISO dates', () => {
    const entries = loadChangelog()
    expect(entries.length).toBe(changelog.length)
    expect(entries.length).toBeGreaterThan(0)
    for (let i = 1; i < entries.length; i += 1) {
      expect(entries[i - 1]!.date >= entries[i]!.date).toBe(true)
    }
    expect(entries.every((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry.date))).toBe(true)
    expect(entries.some((entry) => entry.date === '2026-10-24')).toBe(true)
    expect(entries.some((entry) => /locked forecast/i.test(`${entry.title} ${entry.note}`))).toBe(true)
  })

  it('drops malformed rows and treats a short list as thin', () => {
    const entries = loadChangelog([
      { date: '2026-11-01', title: 'Valid', note: 'A real note.' },
      { date: 'not-a-date', title: 'Bad', note: 'Nope.' },
      { title: 'Missing date', note: 'Nope.' },
    ])
    expect(entries).toEqual([{ date: '2026-11-01', title: 'Valid', note: 'A real note.' }])
    expect(changelogIsThin(entries)).toBe(true)
    expect(changelogIsThin(new Array(20).fill({ date: '2026-10-24', title: 'A', note: 'B' }))).toBe(false)
  })
})
