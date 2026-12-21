/**
 * @vitest-environment happy-dom
 */
import { createElement, act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const navState = vi.hoisted(() => ({ pathname: '/' }))

vi.mock('next/navigation', () => ({
  usePathname: () => navState.pathname,
}))

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string
    children?: unknown
    [key: string]: unknown
  }) => createElement('a', { href, ...props }, children as never),
}))

import { FORECAST_NAV_LINKS, ForecastsNav } from '@/components/forecasts-nav'
import { NavFold } from '@/components/nav-fold'
import { navItems } from '@/components/shell'

const BETTING = /\b(odds|bookmakers?|bookies|tips?|tipsters?|wagers?|stakes?|payouts?|bet now|free bets?)\b/i

function visible(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

describe('Forecasts header dropdown markup', () => {
  it('lists overview, cricket and chess destinations', () => {
    expect(FORECAST_NAV_LINKS).toEqual([
      ['/predictions', 'Overview'],
      ['/predictions/cricket', 'Cricket'],
      ['/predictions/chess', 'Chess'],
    ])
    const html = renderToStaticMarkup(createElement(ForecastsNav, { layout: 'bar' }))
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('aria-haspopup="true"')
    expect(html).toContain('aria-controls=')
    expect(html).toContain('href="/predictions"')
    expect(html).toContain('href="/predictions/cricket"')
    expect(html).toContain('href="/predictions/chess"')
    expect(visible(html)).toContain('Forecasts')
    expect(visible(html)).toContain('Overview')
    expect(visible(html)).toContain('Cricket')
    expect(visible(html)).toContain('Chess')
    expect(html).not.toMatch(BETTING)
  })

  it('keeps Forecasts in the primary nav only while forecast pages are public', () => {
    expect(navItems(true).map(([href]) => href)).toContain('/predictions')
    expect(navItems(false).map(([href]) => href)).not.toContain('/predictions')
    expect(readFileSync('src/components/shell.tsx', 'utf8')).toContain('ForecastsNav')
  })
})

describe('Forecasts header dropdown interaction', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    navState.pathname = '/'
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
  })

  function render(node: ReactElement = createElement(ForecastsNav, { layout: 'bar' })) {
    act(() => {
      root.render(node)
    })
  }

  function trigger(): HTMLButtonElement {
    const button = container.querySelector<HTMLButtonElement>('.nav-forecasts-trigger')
    if (!button) throw new Error('missing Forecasts trigger')
    return button
  }

  function menu(): HTMLUListElement {
    const list = container.querySelector<HTMLUListElement>('.nav-forecasts-menu')
    if (!list) throw new Error('missing Forecasts menu')
    return list
  }

  it('opens and closes from the trigger and exposes the destination links', () => {
    render()
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
    expect(menu().hidden).toBe(true)

    act(() => {
      trigger().click()
    })
    expect(trigger().getAttribute('aria-expanded')).toBe('true')
    expect(menu().hidden).toBe(false)
    expect([...menu().querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
      '/predictions',
      '/predictions/cricket',
      '/predictions/chess',
    ])

    act(() => {
      trigger().click()
    })
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
    expect(menu().hidden).toBe(true)
  })

  it('opens with Enter or Space and closes with Escape', () => {
    render()
    act(() => {
      trigger().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      trigger().click()
    })
    expect(trigger().getAttribute('aria-expanded')).toBe('true')

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(trigger())

    act(() => {
      trigger().dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
      trigger().click()
    })
    expect(menu().hidden).toBe(false)
  })

  it('moves through the menu with Tab order and arrow keys', () => {
    render()
    act(() => {
      trigger().focus()
      trigger().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    const links = [...menu().querySelectorAll('a')]
    expect(trigger().getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(links[0])

    act(() => {
      menu().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    expect(document.activeElement).toBe(links[1])

    act(() => {
      links[2]?.focus()
    })
    expect(document.activeElement).toBe(links[2])
  })

  it('closes on an outside click, a destination click, and a route change', () => {
    render()
    act(() => {
      trigger().click()
    })
    expect(menu().hidden).toBe(false)

    act(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    })
    expect(menu().hidden).toBe(true)

    act(() => {
      trigger().click()
    })
    const cricket = menu().querySelector<HTMLAnchorElement>('a[href="/predictions/cricket"]')
    act(() => {
      cricket?.click()
    })
    expect(menu().hidden).toBe(true)

    act(() => {
      trigger().click()
    })
    expect(menu().hidden).toBe(false)
    navState.pathname = '/predictions/chess'
    render()
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
    expect(menu().hidden).toBe(true)
    expect(menu().querySelector('a[href="/predictions/chess"]')?.getAttribute('aria-current')).toBe('page')
  })
})

describe('mobile primary menu fold', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    navState.pathname = '/'
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
  })

  function renderFold() {
    act(() => {
      root.render(
        createElement(
          NavFold,
          null,
          createElement('nav', { 'aria-label': 'Primary' }, createElement(ForecastsNav, { layout: 'fold' })),
        ),
      )
    })
  }

  it('closes after a Forecasts destination is chosen and after the route changes', () => {
    renderFold()
    const fold = container.querySelector<HTMLDetailsElement>('details.nav-fold')
    const trigger = container.querySelector<HTMLButtonElement>('.nav-forecasts-trigger')
    if (!fold || !trigger) throw new Error('missing mobile fold')

    act(() => {
      fold.open = true
      trigger.click()
    })
    expect(fold.open).toBe(true)
    const cricket = container.querySelector<HTMLAnchorElement>('a[href="/predictions/cricket"]')
    act(() => {
      cricket?.click()
    })
    expect(fold.open).toBe(false)

    act(() => {
      fold.open = true
    })
    navState.pathname = '/about'
    renderFold()
    expect(container.querySelector<HTMLDetailsElement>('details.nav-fold')?.open).toBe(false)
  })
})
