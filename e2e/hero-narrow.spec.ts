import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { expect, test } from '@playwright/test'

const cssPath = path.resolve('src/app/(frontend)/styles.css')

test('chess card confidence stays inside the card at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  const html = `<!doctype html><html><head><link rel="stylesheet" href="${pathToFileURL(cssPath).href}"></head><body style="margin:0;width:320px">
<article class="hero-card texture-chess">
  <div class="hero-copy">
    <p class="form-rank">This site's draft form rank: 1</p>
    <p class="official-rank">Official FIDE world rank: 7 (November 2026 standard list)</p>
    <h2 class="hero-name">Praggnanandhaa R</h2>
    <div class="hero-stats">
      <div class="stat confidence-stat">
        <span class="confidence confidence-high">
          <span class="confidence-label">High</span>
          <span class="confidence-detail">Deviation 80 of 350 · 95% band 1440–1760</span>
        </span>
      </div>
    </div>
  </div>
</article></body></html>`
  await page.setContent(html, { waitUntil: 'load' })
  const box = await page.evaluate(() => {
    const card = document.querySelector('.hero-card') as HTMLElement
    const label = document.querySelector('.confidence-label') as HTMLElement
    const detail = document.querySelector('.confidence-detail') as HTMLElement
    const cardBox = card.getBoundingClientRect()
    const inside = (node: HTMLElement) => {
      const rect = node.getBoundingClientRect()
      return rect.left >= cardBox.left - 0.5 && rect.right <= cardBox.right + 0.5 && node.scrollWidth <= node.clientWidth + 1
    }
    return {
      label: inside(label),
      detail: inside(detail),
      labelText: label.textContent,
      detailText: detail.textContent,
      cardRight: cardBox.right,
      detailRight: detail.getBoundingClientRect().right,
    }
  })
  expect(box.labelText).toBe('High')
  expect(box.detailText).toContain('1760')
  expect(box.label).toBe(true)
  expect(box.detail).toBe(true)
  expect(box.detailRight).toBeLessThanOrEqual(box.cardRight + 0.5)
})
