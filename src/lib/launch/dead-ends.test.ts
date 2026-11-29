import { describe, expect, it } from 'vitest'

import { comingSoonDeadEnd } from './dead-ends'

describe('coming soon dead ends', () => {
  it('flags a placeholder page', () => {
    expect(comingSoonDeadEnd('This ranking is coming soon.')).toMatch(/coming soon/i)
    expect(comingSoonDeadEnd('Method [BOTP PUBLIC RESULTS TBC]')).toMatch(/TBC/)
    expect(comingSoonDeadEnd('lorem ipsum dolor sit amet, consectetur')).toMatch(/lorem ipsum/i)
  })

  it('leaves a real ranking page alone', () => {
    expect(comingSoonDeadEnd('Who is best on the planet right now. Cricket places 1 to 40.')).toBeNull()
  })
})
