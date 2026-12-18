'use client'
import { useEffect } from 'react'

// OBS-01: reports uncaught browser errors to /store/client-error (message and page path only, never page content or form data).
// Capped per page view so a loop cannot flood the server.
export function ErrorReporter({ where = 'storefront' }: { where?: string }) {
  useEffect(() => {
    let sent = 0
    const send = (message: string) => {
      if (sent++ >= 3) return
      try { navigator.sendBeacon?.('/store/client-error', new Blob([JSON.stringify({ where, path: location.pathname, message: String(message).slice(0, 300) })], { type: 'application/json' })) } catch { /* nothing to do */ }
    }
    const onError = (e: ErrorEvent) => send(e.message || 'Script error')
    const onRejection = (e: PromiseRejectionEvent) => send(e.reason instanceof Error ? e.reason.message : 'Unhandled promise rejection')
    window.addEventListener('error', onError); window.addEventListener('unhandledrejection', onRejection)
    return () => { window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onRejection) }
  }, [where])
  return null
}
