import { expect, test, type Page } from '@playwright/test'

import { comingSoonDeadEnd } from '../src/lib/launch/dead-ends'
import { RECRUITER_STOPS, SLOW_4G, plainHeading } from './recruiter-path'

async function throttle(page: Page) {
  const client = await page.context().newCDPSession(page)
  await client.send('Network.enable')
  await client.send('Network.emulateNetworkConditions', SLOW_4G)
  await client.send('Emulation.setCPUThrottlingRate', { rate: 4 })
}

async function assertPage(page: Page, path: string) {
  await page.goto(path, { waitUntil: 'domcontentloaded' })
  const heading = (await page.locator('h1').first().innerText()).replace(/\s+/g, ' ').trim()
  expect(plainHeading(heading), `heading on ${path}: ${heading}`).toBe(true)
  const figures = await page.locator('figure').evaluateAll((nodes) =>
    nodes.filter((node) => !node.querySelector('figcaption') && !node.getAttribute('aria-label')).length,
  )
  expect(figures, `${path} has a figure without a caption`).toBe(0)
  const tables = await page.locator('table').evaluateAll((nodes) =>
    nodes.filter((node) => !node.querySelector('caption') && !node.getAttribute('aria-label')).length,
  )
  expect(tables, `${path} has a table without a caption`).toBe(0)
  const hrefs = await page.locator('a[href]').evaluateAll((nodes) =>
    nodes
      .map((node) => (node as HTMLAnchorElement).getAttribute('href') || '')
      .filter((href) => href.startsWith('/') && !href.startsWith('//')),
  )
  const unique = [...new Set(hrefs.map((href) => href.split('?')[0].split('#')[0]))]
  expect(unique.length, `${path} has no way onward`).toBeGreaterThan(0)
  expect(unique.some((href) => href === '/' || href === ''), `${path} has no way back home`).toBe(true)
  const mainText = await page.locator('main').innerText()
  expect(comingSoonDeadEnd(mainText), `${path} is a coming-soon dead end`).toBeNull()
  const broken: string[] = []
  for (const href of unique) {
    if (href === path) continue
    const response = await page.request.get(href)
    if (response.status() >= 400) broken.push(`${href} ${response.status()}`)
  }
  expect(broken, `${path} broken links`).toEqual([])
}

test('recruiter can walk the phone-width site on slow 4G and get back home', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await throttle(page)
  const visited: string[] = []
  for (const stop of RECRUITER_STOPS) {
    const probe = await page.request.get(stop.path)
    if (!stop.required && probe.status() === 404) continue
    expect(probe.status(), stop.path).toBe(200)
    await assertPage(page, stop.path)
    visited.push(stop.path)
  }
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('h1').first()).toContainText(/best on the planet/i)
  expect(visited).toContain('/')
  expect(visited).toContain('/cricket')
  expect(visited).toContain('/about')
  expect(visited).toContain('/methodology')
  expect(visited).toContain('/compare')

  await page.goto('/cricket', { waitUntil: 'domcontentloaded' })
  const next = page.getByRole('link', { name: 'Next' })
  if (await next.count()) {
    await next.first().click()
    await expect(page).toHaveURL(/\/cricket\/places\/2/)
    await expect(page.locator('h1').first()).toContainText(/cricket/i)
    await page.getByRole('link', { name: /cricket ranking/i }).click()
    await expect(page).toHaveURL(/\/cricket\/?$/)
  }
  await page.locator('.wordmark').click()
  await expect(page).toHaveURL(/\/$/)
})
