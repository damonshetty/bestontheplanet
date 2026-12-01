import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { CookieBanner, CookieSettingsLink } from '@/components/cookie-banner'
import PrivacyPage from '@/app/(frontend)/privacy/page'

import {
  CONSENT_DENIED,
  CONSENT_STORAGE_KEY,
  PUBLIC_GA_MEASUREMENT_ID,
  WAIT_FOR_UPDATE_MS,
  aboutAnalyticsSentence,
  analyticsBootstrap,
  consentDefault,
  consentUpdate,
  gaCookieNames,
  gtagScriptUrl,
  measurementId,
  trackingFooterLine,
} from './ga'

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => createElement('a', { href }, children),
}))

type LayerItem = unknown[]

function boot(options?: {
  id?: string
  stored?: 'granted' | 'denied' | null
  cookies?: Record<string, string>
  search?: string
  storage?: Map<string, string>
}) {
  const id = options?.id ?? PUBLIC_GA_MEASUREMENT_ID
  const storage = options?.storage ?? new Map<string, string>()
  if (options?.stored) storage.set(CONSENT_STORAGE_KEY, options.stored)
  const jar = new Map<string, string>(Object.entries(options?.cookies ?? {}))
  const scripts: string[] = []
  const attrs: Record<string, string> = {}
  const document = {
    documentElement: {
      setAttribute(name: string, value: string) {
        attrs[name] = value
      },
    },
    head: {
      appendChild(node: { src?: string }) {
        if (node.src) scripts.push(node.src)
      },
    },
    createElement() {
      return { async: false, src: '' }
    },
    get cookie() {
      return [...jar.entries()].map(([key, value]) => `${key}=${value}`).join('; ')
    },
    set cookie(raw: string) {
      const parts = raw.split(';').map((part) => part.trim())
      const eq = parts[0].indexOf('=')
      const name = parts[0].slice(0, eq).trim()
      const value = parts[0].slice(eq + 1)
      const drop = parts.slice(1).some((part) => /^expires=/i.test(part) || /^max-age=0$/i.test(part))
      if (!name) return
      if (drop) jar.delete(name)
      else jar.set(name, value)
    },
  }
  const sandbox: Record<string, unknown> = {
    document,
    location: { hostname: 'bestontheplanet.org', search: options?.search ?? '' },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value)
      },
    },
    Date,
  }
  sandbox.window = sandbox
  runInNewContext(analyticsBootstrap(id), sandbox, { timeout: 1000 })
  const dataLayer = (sandbox.dataLayer ?? []) as LayerItem[]
  const api = sandbox.botpAnalytics as {
    apply: (choice: 'granted' | 'denied') => void
    getChoice: () => 'granted' | 'denied' | null
    measurementId: string
  }
  return { sandbox, storage, jar, scripts, attrs, dataLayer, api, id }
}

function command(item: LayerItem, name: string, second?: string) {
  return item[0] === name && (second === undefined || item[1] === second)
}

describe('measurement id', () => {
  it('stays off unless the public env var is a GA4 id', () => {
    expect(measurementId({})).toBeNull()
    expect(measurementId({ NEXT_PUBLIC_GA_MEASUREMENT_ID: '' })).toBeNull()
    expect(measurementId({ NEXT_PUBLIC_GA_MEASUREMENT_ID: '  ' })).toBeNull()
    expect(measurementId({ NEXT_PUBLIC_GA_MEASUREMENT_ID: 'GTM-ABC123' })).toBeNull()
    expect(measurementId({ NEXT_PUBLIC_GA_MEASUREMENT_ID: 'g-fscgz4jw3h' })).toBeNull()
    expect(measurementId({ NEXT_PUBLIC_GA_MEASUREMENT_ID: 'G-FSCGZ4JW3H</script>' })).toBeNull()
    expect(measurementId({ NEXT_PUBLIC_GA_MEASUREMENT_ID: PUBLIC_GA_MEASUREMENT_ID })).toBe(PUBLIC_GA_MEASUREMENT_ID)
  })

  it('refuses to build a snippet for an invalid id', () => {
    expect(() => analyticsBootstrap('GTM-ABC')).toThrow()
    expect(() => gtagScriptUrl('")).alert(1)//')).toThrow()
  })
})

describe('consent defaults', () => {
  it('denies analytics and every ad signal, and waits for an update', () => {
    expect(consentDefault()).toEqual({
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      wait_for_update: WAIT_FOR_UPDATE_MS,
    })
    expect(WAIT_FOR_UPDATE_MS).toBeGreaterThan(0)
    expect(consentUpdate('granted')).toEqual({ ...CONSENT_DENIED, analytics_storage: 'granted' })
    expect(consentUpdate('denied')).toEqual(CONSENT_DENIED)
  })

  it('names the GA4 cookies and the two-year lifetime', () => {
    expect(gaCookieNames(PUBLIC_GA_MEASUREMENT_ID)).toEqual([
      { name: '_ga', lifetime: '2 years', purpose: expect.any(String) },
      { name: '_ga_FSCGZ4JW3H', lifetime: '2 years', purpose: expect.any(String) },
    ])
  })
})

describe('gtag bootstrap', () => {
  const url = gtagScriptUrl(PUBLIC_GA_MEASUREMENT_ID)

  it('puts consent default in the snippet before any config call', () => {
    const source = analyticsBootstrap(PUBLIC_GA_MEASUREMENT_ID)
    expect(source.indexOf(JSON.stringify(consentDefault()))).toBeGreaterThan(-1)
    expect(source.indexOf("'consent', 'default'")).toBeLessThan(source.indexOf("'config'"))
    expect(source).toContain(url)
    expect(source).not.toContain('gtm.js')
    expect(source).not.toContain('GTM-')
  })

  it('does not configure the tag or write a GA cookie before Accept', () => {
    const session = boot({ cookies: { theme: 'dark' } })
    expect(session.api.getChoice()).toBeNull()
    expect(session.scripts).toEqual([])
    expect(session.dataLayer.some((item) => command(item, 'config'))).toBe(false)
    expect(session.dataLayer.some((item) => command(item, 'js'))).toBe(false)
    const defaults = session.dataLayer.filter((item) => command(item, 'consent', 'default'))
    expect(defaults).toHaveLength(1)
    expect(defaults[0][2]).toEqual(consentDefault())
    expect(session.sandbox[`ga-disable-${PUBLIC_GA_MEASUREMENT_ID}`]).toBe(true)
    expect([...session.jar.keys()]).toEqual(['theme'])
  })

  it('grants only analytics_storage on Accept and then loads gtag.js', () => {
    const session = boot()
    session.api.apply('granted')
    expect(session.api.getChoice()).toBe('granted')
    expect(session.storage.get(CONSENT_STORAGE_KEY)).toBe('granted')
    expect(session.scripts).toEqual([url])
    expect(session.sandbox[`ga-disable-${PUBLIC_GA_MEASUREMENT_ID}`]).toBe(false)
    const updates = session.dataLayer.filter((item) => command(item, 'consent', 'update'))
    expect(updates).toHaveLength(1)
    expect(updates[0][2]).toEqual(consentUpdate('granted'))
    const config = session.dataLayer.find((item) => command(item, 'config'))
    expect(config?.[1]).toBe(PUBLIC_GA_MEASUREMENT_ID)
    expect(config?.[2]).toEqual({})
    const defaultAt = session.dataLayer.findIndex((item) => command(item, 'consent', 'default'))
    const updateAt = session.dataLayer.findIndex((item) => command(item, 'consent', 'update'))
    const configAt = session.dataLayer.findIndex((item) => command(item, 'config'))
    expect(defaultAt).toBeGreaterThanOrEqual(0)
    expect(defaultAt).toBeLessThan(updateAt)
    expect(updateAt).toBeLessThan(configAt)
    expect([...session.jar.keys()].filter((name) => name === '_ga' || name.startsWith('_ga_'))).toEqual([])
  })

  it('stays denied on Reject and does not load the tag', () => {
    const session = boot({ cookies: { _ga: 'GA1.1.1.1', _ga_FSCGZ4JW3H: 'GS1.1.1', theme: 'dark' } })
    session.api.apply('denied')
    expect(session.api.getChoice()).toBe('denied')
    expect(session.scripts).toEqual([])
    expect(session.dataLayer.some((item) => command(item, 'config'))).toBe(false)
    const updates = session.dataLayer.filter((item) => command(item, 'consent', 'update'))
    expect(updates.map((item) => item[2])).toEqual([consentUpdate('denied')])
    expect(session.sandbox[`ga-disable-${PUBLIC_GA_MEASUREMENT_ID}`]).toBe(true)
    expect(session.jar.has('_ga')).toBe(false)
    expect(session.jar.has('_ga_FSCGZ4JW3H')).toBe(false)
    expect(session.jar.get('theme')).toBe('dark')
    expect(session.attrs['data-analytics-consent']).toBe('denied')
  })

  it('re-applies a saved Accept before config on the next load', () => {
    const first = boot()
    first.api.apply('granted')
    const second = boot({ storage: first.storage })
    expect(second.api.getChoice()).toBe('granted')
    expect(second.scripts).toEqual([url])
    const defaultAt = second.dataLayer.findIndex((item) => command(item, 'consent', 'default'))
    const updateAt = second.dataLayer.findIndex((item) => command(item, 'consent', 'update'))
    const configAt = second.dataLayer.findIndex((item) => command(item, 'config'))
    expect(second.dataLayer[defaultAt][2]).toEqual(consentDefault())
    expect(second.dataLayer[updateAt][2]).toEqual(consentUpdate('granted'))
    expect(defaultAt).toBeLessThan(updateAt)
    expect(updateAt).toBeLessThan(configAt)
    expect(second.sandbox[`ga-disable-${PUBLIC_GA_MEASUREMENT_ID}`]).toBe(false)
  })

  it('re-applies a saved Reject without config or GA cookies', () => {
    const first = boot()
    first.api.apply('denied')
    const second = boot({
      storage: first.storage,
      cookies: { _ga: 'GA1.1.9.9', _gid: 'gone', other: 'keep' },
    })
    expect(second.api.getChoice()).toBe('denied')
    expect(second.scripts).toEqual([])
    expect(second.dataLayer.some((item) => command(item, 'config'))).toBe(false)
    const update = second.dataLayer.find((item) => command(item, 'consent', 'update'))
    expect(update?.[2]).toEqual(consentUpdate('denied'))
    expect(second.jar.has('_ga')).toBe(false)
    expect(second.jar.has('_gid')).toBe(false)
    expect(second.jar.get('other')).toBe('keep')
  })

  it('withdraws a previous Accept and clears GA cookies', () => {
    const session = boot({ stored: 'granted', cookies: { _ga: 'GA1.1.1.1', _ga_FSCGZ4JW3H: '1' } })
    expect(session.scripts).toEqual([url])
    session.api.apply('denied')
    expect(session.storage.get(CONSENT_STORAGE_KEY)).toBe('denied')
    expect(session.sandbox[`ga-disable-${PUBLIC_GA_MEASUREMENT_ID}`]).toBe(true)
    expect(session.jar.has('_ga')).toBe(false)
    expect(session.jar.has('_ga_FSCGZ4JW3H')).toBe(false)
    const updates = session.dataLayer.filter((item) => command(item, 'consent', 'update'))
    expect(updates.at(-1)?.[2]).toEqual(consentUpdate('denied'))
  })

  it('turns on debug_mode only for the ga_debug query', () => {
    const plain = boot()
    plain.api.apply('granted')
    const debug = boot({ search: '?ga_debug=1' })
    debug.api.apply('granted')
    const plainConfig = plain.dataLayer.find((item) => command(item, 'config'))
    const debugConfig = debug.dataLayer.find((item) => command(item, 'config'))
    expect(plainConfig?.[2]).toEqual({})
    expect(debugConfig?.[2]).toEqual({ debug_mode: true })
  })
})

describe('pages build wiring', () => {
  it('sets the public measurement ID for the static export and not for unit CI', () => {
    const snapshot = readFileSync('scripts/pages-snapshot.sh', 'utf8')
    const workflow = readFileSync('.github/workflows/pages-deploy.yml', 'utf8')
    const ci = readFileSync('.github/workflows/ci.yml', 'utf8')
    const compose = readFileSync('docker-compose.preview.yml', 'utf8')
    expect(snapshot).toContain(`NEXT_PUBLIC_GA_MEASUREMENT_ID:-${PUBLIC_GA_MEASUREMENT_ID}`)
    expect(workflow).toContain(`NEXT_PUBLIC_GA_MEASUREMENT_ID: '${PUBLIC_GA_MEASUREMENT_ID}'`)
    expect(compose).toContain(`NEXT_PUBLIC_GA_MEASUREMENT_ID:-${PUBLIC_GA_MEASUREMENT_ID}`)
    expect(ci).not.toContain('NEXT_PUBLIC_GA_MEASUREMENT_ID')
    expect(snapshot).toContain('unset SITE_NOINDEX')
    expect(snapshot).not.toMatch(/^export SITE_NOINDEX=true$/m)
    expect(workflow).not.toContain("SITE_NOINDEX: 'true'")
    expect(snapshot).toContain('BOTP_PUBLIC_FORECASTS=on')
    expect(workflow).toContain("BOTP_PUBLIC_FORECASTS: 'on'")
    expect(compose).toContain("BOTP_PUBLIC_FORECASTS: 'off'")
  })
})

describe('cookie banner', () => {
  it('renders Accept and Reject with the same control, no checkbox, and a privacy link', () => {
    const html = renderToStaticMarkup(createElement(CookieBanner))
    const buttons = [...html.matchAll(/<button[^>]*class="cookie-choice"[^>]*>/g)].map((match) => match[0])
    expect(buttons).toHaveLength(2)
    expect(buttons[0]).toBe(buttons[1])
    expect(html).toContain('>Reject<')
    expect(html).toContain('>Accept<')
    expect(html).toContain('href="/privacy"')
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="false"')
    expect(html).not.toMatch(/type="checkbox"|checked/i)
    expect(html).not.toContain('gtag/js')
  })

  it('offers cookie settings as a button the footer can mount', () => {
    const html = renderToStaticMarkup(createElement(CookieSettingsLink))
    expect(html).toContain('Cookie settings')
    expect(html).toContain('type="button"')
    expect(html).toContain('class="cookie-settings"')
  })
})

describe('privacy notice', () => {
  it('describes GA4, the cookies, consent, withdrawal and Google without inventing a contact', () => {
    const previous = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID
    process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = PUBLIC_GA_MEASUREMENT_ID
    const html = renderToStaticMarkup(createElement(PrivacyPage))
    if (previous === undefined) delete process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID
    else process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID = previous
    expect(html).toContain('Privacy notice')
    expect(html).toContain('A public contact email will appear here before the site is opened to search engines.')
    expect(html).not.toMatch(/placeholder@|OPERATOR_NAME|OPERATOR_EMAIL|Your Name/i)
    expect(html).toContain(PUBLIC_GA_MEASUREMENT_ID)
    expect(html).toContain('_ga')
    expect(html).toContain('_ga_FSCGZ4JW3H')
    expect(html).toContain('2 years')
    expect(html).toContain(CONSENT_STORAGE_KEY)
    expect(html).toContain('granted')
    expect(html).toContain('denied')
    expect(html).toContain('does not run until you accept')
    expect(html).toContain('Cookie settings')
    expect(html).toContain('processor')
    expect(html).toContain('IP')
    expect(html).toContain('ad personalisation')
    expect(html).not.toContain('gtag/js?id=')
  })
})

describe('footer and about copy', () => {
  it('keeps the no-tracking line until analytics is configured', () => {
    expect(trackingFooterLine(false)).toBe('No tracking, no advertising, no third-party fonts.')
    expect(trackingFooterLine(true)).toContain('Analytics stays off until you accept')
    expect(aboutAnalyticsSentence(false)).toBe('There is no advertising and no analytics.')
    expect(aboutAnalyticsSentence(true)).toContain('only after you accept')
  })
})
