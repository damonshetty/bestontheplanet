import { describe, expect, it } from 'vitest'

import { assertCollectionAllowed } from './policy'

describe('collection policy', () => {
  it('blocks hosts whose terms forbid scraping, including subdomains', () => {
    expect(() => assertCollectionAllowed('https://www.formula1.com/en/results.html')).toThrow(/do-not-scrape/)
    expect(() => assertCollectionAllowed('https://www.atptour.com/en/rankings')).toThrow(/do-not-scrape/)
    expect(() => assertCollectionAllowed('https://www.pdc.tv/order-of-merit')).toThrow(/do-not-scrape/)
    expect(() => assertCollectionAllowed('https://cuetracker.net/players')).toThrow(/do-not-scrape/)
    expect(() => assertCollectionAllowed('https://www.worldsnooker.com/rankings')).toThrow(/do-not-scrape/)
    expect(() => assertCollectionAllowed('https://www.wst.tv/rankings')).toThrow(/do-not-scrape/)
    expect(() => assertCollectionAllowed('https://api.openf1.org/v1/sessions')).toThrow(/do-not-scrape/)
    expect(() => assertCollectionAllowed('https://api.jolpi.ca/ergast/f1/2024/results.json')).toThrow(/do-not-scrape/)
  })

  it('allows the licensed open datasets', () => {
    expect(() => assertCollectionAllowed('https://cricsheet.org/downloads/')).not.toThrow()
    expect(() => assertCollectionAllowed('https://lichess.org/api/games/user/demo')).not.toThrow()
    expect(() => assertCollectionAllowed('https://query.wikidata.org/sparql')).not.toThrow()
  })
})