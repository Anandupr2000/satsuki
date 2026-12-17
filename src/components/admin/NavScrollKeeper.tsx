'use client'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'

/**
 * Admin sidebar: after you open a page, make sure its (highlighted) link is visible.
 * Payload's sidebar can start again from the top when the page changes, so a link far down the list
 * (for example "Site settings") ends up out of sight. This only scrolls when the active link is outside the visible part of
 * the sidebar; it never touches anything else and renders nothing.
 */
export function NavScrollKeeper() {
  const pathname = usePathname()
  useEffect(() => {
    const reveal = () => {
      const box = document.querySelector<HTMLElement>('.nav__scroll')
      const active = box?.querySelector<HTMLElement>('.nav__link-indicator')?.closest<HTMLElement>('.nav__link')
      if (!box || !active) return
      const b = box.getBoundingClientRect()
      const a = active.getBoundingClientRect()
      if (a.top >= b.top && a.bottom <= b.bottom) return // already visible: leave the scroll position alone
      box.scrollTop += a.top - b.top - (b.height - a.height) / 2 // bring it to the middle of the sidebar
    }
    reveal()
    const t = window.setTimeout(reveal, 200) // once more after the new page has settled
    return () => window.clearTimeout(t)
  }, [pathname])
  return null
}