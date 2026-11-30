import { describe, expect, it } from 'vitest'

import { adrBlocks, linkParts, loadAdrs, parseAdr } from './adrs'

describe('architecture ADRs', () => {
  const adrs = loadAdrs()

  it('renders eight decisions, including the plan-only and undeployed ones', () => {
    expect(adrs).toHaveLength(8)
    const text = adrs.map((adr) => `${adr.title}\n${adr.status}\n${adr.body}`).join('\n')
    expect(text).toMatch(/Plan only/)
    expect(text).toMatch(/not deployed/i)
    expect(text).toMatch(/Merged to main in pull request #33 on 29 Nov 2026\. Not deployed\./)
    expect(text).not.toMatch(/Draft pull request #33, not merged/)
    expect(text).toMatch(/58 of 66/)
    expect(text).toMatch(/66 of 66/)
    expect(text).toMatch(/For demonstration only, not betting advice/)
    expect(text).toMatch(/£10/)
    expect(text).toMatch(/billing currency/)
    expect(text).toMatch(/classified the eight misses as checker bugs/)
    expect(text).not.toMatch(/quieter model/)
    expect(text).toMatch(/rt-20261128T221543Z/)
    expect(text).toMatch(/fixes pending/)
    expect(text).toContain('https://www.begambleaware.org/')
  })

  it('keeps a title and a status on every file', () => {
    for (const adr of adrs) {
      expect(adr.title.length).toBeGreaterThan(8)
      expect(adr.status.length).toBeGreaterThan(8)
      expect(adr.body.length).toBeGreaterThan(40)
    }
  })

  it('parses a short file and its links', () => {
    const adr = parseAdr('example', '# A decision\n\nStatus: In this repository.\n\nSee [the site](https://bestontheplanet.org/).\n')
    expect(adr.title).toBe('A decision')
    expect(adrBlocks(adr.body)).toEqual([{ type: 'p', text: 'See [the site](https://bestontheplanet.org/).' }])
    expect(linkParts(adr.body)).toContainEqual({ kind: 'link', text: 'the site', href: 'https://bestontheplanet.org/' })
  })
})
