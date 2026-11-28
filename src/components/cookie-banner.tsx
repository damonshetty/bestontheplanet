'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

import { CONSENT_STORAGE_KEY, type ConsentChoice } from '@/lib/analytics/ga'

function storedChoice(): ConsentChoice | null {
  const fromApi = window.botpAnalytics?.getChoice()
  if (fromApi === 'granted' || fromApi === 'denied') return fromApi
  try {
    const value = window.localStorage.getItem(CONSENT_STORAGE_KEY)
    return value === 'granted' || value === 'denied' ? value : null
  } catch {
    return null
  }
}

export function CookieSettingsLink() {
  return (
    <button
      type="button"
      className="cookie-settings"
      onClick={() => window.dispatchEvent(new Event('botp-cookie-settings'))}
    >
      Cookie settings
    </button>
  )
}

export function CookieBanner() {
  const titleId = useId()
  const textId = useId()
  const choiceId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const openedFromSettings = useRef(false)
  const [open, setOpen] = useState(true)
  const [choice, setChoice] = useState<ConsentChoice | null>(null)
  const [status, setStatus] = useState('')

  useLayoutEffect(() => {
    const existing = storedChoice()
    if (!existing) return
    if (document.documentElement.getAttribute('data-analytics-consent') === 'open') return
    document.documentElement.setAttribute('data-analytics-consent', existing)
  }, [])

  useEffect(() => {
    const onOpen = () => {
      openedFromSettings.current = true
      setChoice(storedChoice())
      document.documentElement.setAttribute('data-analytics-consent', 'open')
      setOpen(true)
      dialogRef.current?.scrollIntoView({ block: 'start' })
      dialogRef.current?.focus()
    }
    window.addEventListener('botp-cookie-settings', onOpen)
    return () => window.removeEventListener('botp-cookie-settings', onOpen)
  }, [])

  useEffect(() => {
    if (!open || !openedFromSettings.current) return
    dialogRef.current?.scrollIntoView({ block: 'start' })
    dialogRef.current?.focus()
  }, [open])

  function choose(next: ConsentChoice) {
    const api = window.botpAnalytics
    if (!api) {
      setStatus('Cookie choices are unavailable because the page script did not run.')
      return
    }
    api.apply(next)
    setChoice(next)
    setStatus(
      next === 'granted'
        ? 'Analytics on. Google Analytics may set analytics cookies.'
        : 'Analytics off. Any Google Analytics cookies on this browser have been cleared.',
    )
    document.documentElement.setAttribute('data-analytics-consent', next)
    setOpen(false)
  }

  return (
    <>
      {open ? (
        <div
          ref={dialogRef}
          id="cookie-banner"
          className="cookie-banner"
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          aria-describedby={choice ? `${textId} ${choiceId}` : textId}
          tabIndex={-1}
        >
          <div className="cookie-banner-inner">
            <h2 id={titleId}>Cookies and analytics</h2>
            <p id={textId}>
              Google Analytics counts visits and which pages are read. It stays off until you choose. Accept
              allows analytics cookies. Reject leaves them off. There is no advertising. You can change this
              later from Cookie settings in the footer. Read the <Link href="/privacy">privacy notice</Link>.
            </p>
            {choice ? (
              <p id={choiceId}>
                Your current choice is {choice === 'granted' ? 'analytics on' : 'analytics off'}.
              </p>
            ) : null}
            <div className="cookie-actions" role="group" aria-label="Cookie choice">
              <button type="button" className="cookie-choice" onClick={() => choose('denied')}>
                Reject
              </button>
              <button type="button" className="cookie-choice" onClick={() => choose('granted')}>
                Accept
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
    </>
  )
}

/** Later client-side navigations. The first load is counted by gtag config. */
export function AnalyticsPageViews() {
  const pathname = usePathname()
  const seen = useRef<string | null>(null)
  useEffect(() => {
    if (seen.current === null) {
      seen.current = pathname
      return
    }
    if (seen.current === pathname) return
    seen.current = pathname
    if (window.botpAnalytics?.getChoice() !== 'granted') return
    window.gtag?.('event', 'page_view', {
      page_path: pathname,
      page_location: window.location.href,
      page_title: document.title,
    })
  }, [pathname])
  return null
}
