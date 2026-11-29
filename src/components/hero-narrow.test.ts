import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const css = readFileSync(path.resolve('src/app/(frontend)/styles.css'), 'utf8')

describe('chess card at 320px', () => {
  it('drops the stripe and lets the confidence line wrap inside the card', () => {
    const narrow = css.slice(css.indexOf('@media (max-width: 480px)'))
    expect(narrow).toContain('.hero-card::after { display: none; }')
    expect(narrow).toContain('max-width: 100%')
    expect(narrow).toContain('overflow-wrap: anywhere')
    expect(narrow).toContain('text-align: left')
  })
})
