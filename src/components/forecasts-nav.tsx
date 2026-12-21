'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'

/** Header destinations under Forecasts. Overview stays first so the hub is one step away. */
export const FORECAST_NAV_LINKS = [
  ['/predictions', 'Overview'],
  ['/predictions/cricket', 'Cricket'],
  ['/predictions/chess', 'Chess'],
] as const

function pathIsCurrent(pathname: string, href: string): boolean {
  if (href === '/predictions') return pathname === '/predictions'
  return pathname === href || pathname.startsWith(`${href}/`)
}

function forecastsSectionCurrent(pathname: string): boolean {
  return pathname === '/predictions' || pathname.startsWith('/predictions/')
}

export function ForecastsNav({ layout }: { layout: 'bar' | 'fold' }) {
  const pathname = usePathname() ?? ''
  const menuId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const [openedOn, setOpenedOn] = useState<string | null>(null)
  const pendingFocus = useRef<'first' | 'last' | null>(null)
  const open = openedOn === pathname
  const sectionCurrent = forecastsSectionCurrent(pathname)

  function close(returnFocus = false) {
    pendingFocus.current = null
    setOpenedOn(null)
    if (returnFocus) buttonRef.current?.focus()
  }

  function toggle() {
    setOpenedOn((current) => (current === pathname ? null : pathname))
  }

  useEffect(() => {
    if (!open) return

    const onPointerDown = (event: PointerEvent) => {
      const root = rootRef.current
      if (root && event.target instanceof Node && !root.contains(event.target)) {
        pendingFocus.current = null
        setOpenedOn(null)
      }
    }
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      pendingFocus.current = null
      setOpenedOn(null)
      buttonRef.current?.focus()
    }
    const onFocusIn = (event: FocusEvent) => {
      const root = rootRef.current
      if (root && event.target instanceof Node && !root.contains(event.target)) {
        pendingFocus.current = null
        setOpenedOn(null)
      }
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('focusin', onFocusIn)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [open])

  useEffect(() => {
    if (!open || !pendingFocus.current) return
    const links = rootRef.current?.querySelectorAll<HTMLAnchorElement>('.nav-forecasts-menu a')
    if (!links?.length) return
    const target = pendingFocus.current === 'last' ? links[links.length - 1] : links[0]
    pendingFocus.current = null
    target?.focus()
  }, [open])

  function onButtonKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      pendingFocus.current = event.key === 'ArrowUp' ? 'last' : 'first'
      setOpenedOn(pathname)
    }
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    const links = [...(rootRef.current?.querySelectorAll<HTMLAnchorElement>('.nav-forecasts-menu a') ?? [])]
    if (links.length === 0) return
    const index = links.findIndex((link) => link === document.activeElement)
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      links[(index + 1 + links.length) % links.length]?.focus()
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      links[(index - 1 + links.length) % links.length]?.focus()
    } else if (event.key === 'Home') {
      event.preventDefault()
      links[0]?.focus()
    } else if (event.key === 'End') {
      event.preventDefault()
      links[links.length - 1]?.focus()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      close(true)
    }
  }

  return (
    <div
      ref={rootRef}
      className={`nav-forecasts nav-forecasts-${layout}${sectionCurrent ? ' is-current' : ''}`}
    >
      <button
        ref={buttonRef}
        type="button"
        className="nav-forecasts-trigger"
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls={menuId}
        onClick={toggle}
        onKeyDown={onButtonKeyDown}
      >
        Forecasts
      </button>
      <ul
        id={menuId}
        className="nav-forecasts-menu"
        hidden={!open}
        onKeyDown={onMenuKeyDown}
      >
        {FORECAST_NAV_LINKS.map(([href, label]) => {
          const current = pathIsCurrent(pathname, href)
          return (
            <li key={href}>
              <Link href={href} aria-current={current ? 'page' : undefined} onClick={() => close()}>
                {label}
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
