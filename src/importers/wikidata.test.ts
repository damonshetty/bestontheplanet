import { describe, expect, it } from 'vitest'

import { parseWikidataPeople } from './wikidata'

describe('Wikidata parser', () => {
  it('reads QIDs as leads and skips bindings without one', () => {
    const leads = parseWikidataPeople({
      results: {
        bindings: [
          {
            person: { value: 'http://www.wikidata.org/entity/Q999999999' },
            personLabel: { value: 'Demo Chess Player A' },
          },
          { personLabel: { value: 'No identifier' } },
        ],
      },
    })

    expect(leads).toEqual([
      {
        name: 'Demo Chess Player A',
        wikidataQid: 'Q999999999',
        sourceUrl: 'http://www.wikidata.org/entity/Q999999999',
        credit: expect.stringContaining('CC0'),
      },
    ])
  })
})