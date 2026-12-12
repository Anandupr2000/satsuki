'use client'
import { useEffect, useState } from 'react'

// Warns staff 5 minutes before their session ends and lets them stay signed in. Status checks are marked as background
// so they never extend the idle clock; only "Stay signed in" (or real work) does. Browser behaviour is not covered by
// the automated tests (see the B03 report).

// Screens where no one is signed in yet: never poll or redirect here.
const PUBLIC_ADMIN_PATHS = ['/admin/login', '/admin/create-first-user', '/admin/forgot', '/admin/reset', '/admin/logout', '/admin/unauthorized']
const onPublicScreen = () => PUBLIC_ADMIN_PATHS.some((p) => location.pathname.startsWith(p))

export function SessionWatcher({ children }: { children?: React.ReactNode }) {
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    let stop = false
    const check = async () => {
      if (onPublicScreen()) return
      try {
        const r = await fetch('/api/users/session-status', { credentials: 'same-origin', headers: { 'X-Satsuki-Background': '1' }, cache: 'no-store' })
        if (r.status === 401) { if (!stop && !onPublicScreen()) location.assign('/admin/login'); return }
        const s = await r.json()
        if (stop) return
        if (s.status !== 'ok') { if (!onPublicScreen()) location.assign('/admin/login') }
        else setLeft(s.warn ? s.secondsLeft : null)
      } catch { /* offline: try again next time */ }
    }
    check()
    const t = setInterval(check, 30_000)
    return () => { stop = true; clearInterval(t) }
  }, [])
  const stay = async () => { await fetch('/api/users/session-touch', { method: 'POST', credentials: 'same-origin' }); setLeft(null) }
  return (
    <>
      {children}
      {left !== null && (
        <div role="alert" style={{ position: 'fixed', bottom: 16, right: 16, zIndex: 9999, background: '#fff', border: '1px solid #c00', padding: '12px 16px', maxWidth: 320, boxShadow: '0 2px 8px rgba(0,0,0,.2)' }}>
          <strong>Your session is about to end</strong>
          <p style={{ margin: '6px 0' }}>You will be signed out in about {Math.max(1, Math.ceil(left / 60))} minute(s) because of inactivity or the 12-hour limit.</p>
          <button type="button" onClick={stay}>Stay signed in</button>
        </div>
      )}
    </>
  )
}
