import { describe, expect, it } from 'vitest'

import { ipHash, parseSubmission, rateLimited, signStamp, spamReason } from './validate'

function form(entries: Record<string, string | string[]>): FormData {
  const data = new FormData()
  for (const [k, v] of Object.entries(entries)) for (const item of Array.isArray(v) ? v : [v]) data.append(k, item)
  return data
}
const good = {
  category: 'snooker',
  eventName: 'Demo Open final',
  eventDate: '2026-10-30',
  player: ['Demo Player A', 'Demo Player B'],
  score: '10-7',
  sourceUrl: 'https://www.wst.tv/some-result',
  contributorName: 'cuefan',
  contributorEmail: 'Fan@Example.org',
  adultConfirmed: 'yes',
}

describe('log a result: validation', () => {
  it('accepts a complete result and tidies it', () => {
    const { input, errors } = parseSubmission(form(good), '2026-11-02', ['snooker'])
    expect(errors).toEqual({})
    expect(input?.contributorEmail).toBe('fan@example.org')
    expect(input?.players).toEqual(['Demo Player A', 'Demo Player B'])
  })
  it('requires an https source link', () => {
    expect(parseSubmission(form({ ...good, sourceUrl: '' }), '2026-11-02', ['snooker']).errors.sourceUrl).toMatch(/required/)
    expect(parseSubmission(form({ ...good, sourceUrl: 'http://x.org/a' }), '2026-11-02', ['snooker']).errors.sourceUrl).toBeDefined()
    expect(parseSubmission(form({ ...good, sourceUrl: 'https://localhost/a' }), '2026-11-02', ['snooker']).errors.sourceUrl).toBeDefined()
  })
  it('requires the 18+ confirmation, two different players, a past date and a known sport', () => {
    const { errors } = parseSubmission(
      form({ ...good, adultConfirmed: '', player: ['A', 'a'], eventDate: '2027-01-01', category: 'golf' }),
      '2026-11-02',
      ['snooker'],
    )
    expect(Object.keys(errors).sort()).toEqual(['adultConfirmed', 'category', 'eventDate', 'players'])
  })
})

describe('log a result: spam and rate limits', () => {
  const secret = 's3cret'
  const t0 = 1_800_000_000_000
  it('rejects the honeypot, missing or forged stamps, and bots that post too fast', () => {
    const stamp = signStamp(secret, t0)
    expect(spamReason(form({ stamp }), secret, t0 + 10_000)).toBeNull()
    expect(spamReason(form({ stamp, website: 'http://spam' }), secret, t0 + 10_000)).toBe('honeypot')
    expect(spamReason(form({}), secret, t0 + 10_000)).toBe('no-stamp')
    expect(spamReason(form({ stamp: `${t0}.deadbeefdeadbeefdeadbeefdeadbeef` }), secret, t0 + 10_000)).toBe('bad-stamp')
    expect(spamReason(form({ stamp }), secret, t0 + 1_000)).toBe('too-fast')
    expect(spamReason(form({ stamp }), secret, t0 + 3 * 3_600_000)).toBe('expired')
  })
  it('limits to 5 an hour and 20 a day per address', () => {
    const now = t0
    const ago = (ms: number) => ({ createdAt: new Date(now - ms).toISOString() })
    expect(rateLimited([ago(1000), ago(2000), ago(3000), ago(4000)], now)).toBe(false)
    expect(rateLimited([ago(1000), ago(2000), ago(3000), ago(4000), ago(5000)], now)).toBe(true)
    expect(rateLimited(Array.from({ length: 20 }, (_, i) => ago(2 * 3_600_000 + i)), now)).toBe(true)
  })
  it('hashes addresses so raw IPs are never stored', () => {
    const h = ipHash('s', '203.0.113.9', '2026-11-02')
    expect(h).not.toContain('203')
    expect(h).toHaveLength(24)
    expect(ipHash('s', '203.0.113.9', '2026-11-03')).not.toBe(h)
  })
})

describe('rejected submission retention', async () => {
  const { dueForDeletion, REJECTED_RETENTION } = await import('./validate')
  const now = Date.parse('2026-11-02T12:00:00Z')
  const old = '2026-09-01T12:00:00Z'
  it('is a labelled placeholder', () => {
    expect(REJECTED_RETENTION.label).toContain('TBC')
  })
  it('only picks rejected rows older than the period', () => {
    const rows = [
      { id: 1, status: 'rejected', updatedAt: old },
      { id: 2, status: 'rejected', updatedAt: '2026-10-30T12:00:00Z' },
      { id: 3, status: 'queued', updatedAt: old },
      { id: 4, status: 'accepted', updatedAt: old },
    ]
    expect(dueForDeletion(rows, now).map((r) => r.id)).toEqual([1])
  })
})
