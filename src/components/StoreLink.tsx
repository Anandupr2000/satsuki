'use client'
import Link from 'next/link'
import { useSyncExternalStore, type ComponentProps } from 'react'

/** Pages that are personal to the visitor are never loaded in advance. */
const PRIVATE = /^\/(cart|account)([/?#]|$)/

// One shared "the page has finished loading" flag, so preloading never competes with the current page's own pictures.
let loaded = false
const subscribe = (notify: () => void) => {
  const done = () => { loaded = true; notify() }
  if (loaded || document.readyState === 'complete') { done(); return () => {} }
  window.addEventListener('load', done, { once: true })
  return () => window.removeEventListener('load', done)
}

/**
 * Internal storefront link. Once the current page has loaded, the whole target page is fetched as the link comes on screen, so
 * the first tap opens it straight away (RefreshOnNavigate then brings stock and prices up to date).
 */
export function StoreLink({ href, ...rest }: Omit<ComponentProps<typeof Link>, 'href' | 'prefetch'> & { href: string }) {
  const ready = useSyncExternalStore(subscribe, () => loaded, () => false)
  return <Link {...rest} href={href} prefetch={ready && !PRIVATE.test(href)} />
}
