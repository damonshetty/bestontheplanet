import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const root = path.resolve('.')

function filesUnder(directory: string): string[] {
  const absolute = path.join(root, directory)
  const found: string[] = []
  for (const entry of readdirSync(absolute)) {
    const file = path.join(absolute, entry)
    const stat = statSync(file)
    if (stat.isDirectory()) found.push(...filesUnder(path.relative(root, file)))
    else if (/\.(ts|tsx|js|jsx)$/.test(entry)) found.push(file)
  }
  return found
}

describe('public site isolation', () => {
  it('does not let pages, the public loaders, or the demonstration seed read the backtest files', () => {
    const files = [
      ...filesUnder('src/app'),
      ...filesUnder('src/components'),
      ...filesUnder('src/seed'),
      path.join(root, 'src/lib/data.ts'),
      path.join(root, 'src/lib/recompute.ts'),
    ]
    const hits = files.filter((file) => {
      const source = readFileSync(file, 'utf8')
      return (
        source.includes('data/backtests') ||
        source.includes('backtest-only') ||
        source.includes('lib/backtests') ||
        source.includes('data/live') ||
        source.includes('lib/live') ||
        source.includes('live-track')
      )
    })
    expect(hits).toEqual([])
  })
})
