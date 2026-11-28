import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

/** Pages a recruiter or a rankings reader opens first. */
const PAGES = ['/', '/cricket', '/chess', '/about', '/methodology', '/compare', '/privacy', '/terms']

test.describe('axe', () => {
  for (const path of PAGES) {
    test(`${path} has no serious accessibility violations`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      await page.evaluate(() => {
        for (const animation of document.getAnimations()) animation.finish()
        for (const node of document.querySelectorAll<HTMLElement>('[data-shift]')) {
          node.style.transition = ''
          node.style.transform = ''
        }
      })
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      const serious = results.violations.filter((item) => item.impact === 'serious' || item.impact === 'critical')
      expect(serious, JSON.stringify(serious.map((item) => ({
        id: item.id,
        impact: item.impact,
        help: item.help,
        nodes: item.nodes.slice(0, 3).map((node) => node.html),
      })), null, 2)).toEqual([])
    })
  }
})
