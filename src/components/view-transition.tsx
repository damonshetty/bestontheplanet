'use client'

import { usePathname } from 'next/navigation'
import { useLayoutEffect, useRef } from 'react'

/**
 * Page enter animation. The browser View Transition API was aborting Next.js
 * client navigations (TimeoutError: transition was aborted), so same-document
 * moves use a short transform/opacity animation instead. Full page loads still
 * use the CSS view-transition rules in styles.css.
 */
export function ViewTransitionNavigation({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const ref = useRef<HTMLDivElement>(null)
  const seen = useRef<string | null>(null)

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    if (seen.current === null) {
      seen.current = pathname
      return
    }
    if (seen.current === pathname) return
    seen.current = pathname
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    node.animate(
      [
        { opacity: 0, transform: 'translateY(12px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 320, easing: 'cubic-bezier(.16, 1, .3, 1)', fill: 'both' },
    )
  }, [pathname])

  return <div ref={ref}>{children}</div>
}
