'use client'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'

/** Pages that show stock or prices. */
const CATALOGUE = /^\/($|shop$|collections($|\/)|product\/)/

/**
 * A preloaded page can be a few minutes old. It is shown at once, then re-read from the server, which swaps in current stock and
 * prices without losing scroll position or the chosen colour. A first visit or reload is already current, so it is skipped.
 */
export function RefreshOnNavigate() {
  const pathname = usePathname()
  const router = useRouter()
  const last = useRef(pathname)
  useEffect(() => {
    if (last.current === pathname) return
    last.current = pathname
    if (CATALOGUE.test(pathname)) router.refresh()
  }, [pathname, router])
  return null
}
