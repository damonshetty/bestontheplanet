import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

/** Pages a recruiter or a rankings reader opens first. */
const PAGES = ['/', '/cricket', '/chess', '/about', '/methodology', '/compare', '/privacy', '/terms']

test.describe('axe', () => {
  for (const path of PAGES) {
    test(`${path} has no moderate, serious, or critical accessibility violations`, async ({ page }) => {
      await page.goto(path, { waitUntil: 'domcontentloaded' })
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze()
      const blocking = results.violations.filter(
        (item) => item.impact === 'moderate' || item.impact === 'serious' || item.impact === 'critical',
      )
      expect(blocking, JSON.stringify(blocking.map((item) => ({
        id: item.id,
        impact: item.impact,
        help: item.help,
        nodes: item.nodes.slice(0, 3).map((node) => node.html),
      })), null, 2)).toEqual([])
    })
  }
})
