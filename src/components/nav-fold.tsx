'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react'

/** Phone-width primary menu. Closes after a destination is chosen or the route changes. */
export function NavFold({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const detailsRef = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    if (detailsRef.current) detailsRef.current.open = false
  }, [pathname])

  function onClick(event: MouseEvent<HTMLDetailsElement>) {
    const target = event.target
    if (!(target instanceof Element) || !target.closest('a')) return
    if (detailsRef.current) detailsRef.current.open = false
  }

  return (
    <details ref={detailsRef} className="nav-fold" onClick={onClick}>
      <summary>Menu</summary>
      {children}
    </details>
  )
}
