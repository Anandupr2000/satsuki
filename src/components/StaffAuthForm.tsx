'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/ui'

// One small form for the staff pages (accept invitation, forgot, reset, temporary password). Posts to /api/users/*.
type Mode = 'accept' | 'forgot' | 'reset' | 'temporary'
const CFG: Record<Mode, { path: string; button: string; done: string }> = {
  accept: { path: '/api/users/accept-invite', button: 'Save password and finish', done: 'Your account is ready. You can sign in now.' },
  forgot: { path: '/api/users/forgot-password', button: 'Send reset link', done: 'If that email belongs to an active staff account, a reset link is on its way.' },
  reset: { path: '/api/users/reset-password', button: 'Save new password', done: 'Your password has been changed. Sign in with the new one.' },
  temporary: { path: '/api/users/change-temporary-password', button: 'Choose my password', done: 'Your password is set. Sign in with it now.' },
}

const REDIRECT_SECONDS = 5

export function StaffAuthForm({ mode, token }: { mode: Mode; token?: string }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const cfg = CFG[mode]
  const router = useRouter()
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    if (left === null) return
    if (left <= 0) { router.push('/admin/login'); return }
    const t = setTimeout(() => setLeft(left - 1), 1000)
    return () => clearTimeout(t)
  }, [left, router])
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const password = String(f.get('password') ?? '')
    if (mode !== 'forgot' && password !== String(f.get('confirm') ?? '')) return setMsg({ ok: false, text: 'The two passwords do not match.' })
    setBusy(true); setMsg(null)
    const body: Record<string, string> = mode === 'forgot' ? { email: String(f.get('email') ?? '') } : { password }
    if (token) body.token = token
    if (mode === 'temporary') { body.email = String(f.get('email') ?? ''); body.temporaryPassword = String(f.get('temporaryPassword') ?? '') }
    if (mode === 'accept' && f.get('name')) body.name = String(f.get('name'))
    try {
      const r = await fetch(cfg.path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' })
      const j = await r.json().catch(() => ({}))
      if (r.ok && j.ok !== false) {
        setMsg({ ok: true, text: cfg.done })
        if (mode !== 'forgot') setLeft(REDIRECT_SECONDS)
      }
      else setMsg({ ok: false, text: (j.problems && j.problems.join(' ')) || (j.reason === 'invalid' ? 'This link or code is no longer valid.' : 'Something went wrong. Please try again.') })
    } catch { setMsg({ ok: false, text: 'Could not reach the server. Please try again.' }) }
    setBusy(false)
  }
  return (
    <form onSubmit={submit} className="auth-form">
      {mode === 'accept' && <div className="field"><label className="field-label" htmlFor="name">Your name</label><input className="field-input" id="name" name="name" autoComplete="name" /></div>}
      {(mode === 'forgot' || mode === 'temporary') && <div className="field"><label className="field-label" htmlFor="email">Email</label><input className="field-input" id="email" name="email" type="email" required autoComplete="username" /></div>}
      {mode === 'temporary' && <div className="field"><label className="field-label" htmlFor="temporaryPassword">Temporary password</label><input className="field-input" id="temporaryPassword" name="temporaryPassword" type="password" required autoComplete="current-password" /></div>}
      {mode !== 'forgot' && (
        <>
          <div className="field"><label className="field-label" htmlFor="password">New password</label><input className="field-input" id="password" name="password" type="password" required minLength={12} autoComplete="new-password" /></div>
          <p className="auth-hint">At least 12 characters with an uppercase letter, a lowercase letter, a number and a symbol.</p>
          <div className="field"><label className="field-label" htmlFor="confirm">Repeat the password</label><input className="field-input" id="confirm" name="confirm" type="password" required minLength={12} autoComplete="new-password" /></div>
        </>
      )}
      <p role="status" className={cn('auth-status', msg?.ok ? 'text-ok' : 'text-error')}>{msg?.text ?? ''}</p>
      <button className="btn btn-block" disabled={busy || msg?.ok === true}>{busy ? 'Please wait' : cfg.button}</button>
      {msg?.ok && mode !== 'forgot' && left !== null && (
        <div className="auth-redirect" aria-live="polite">
          <div className="auth-redirect-row">
            <span className="auth-redirect-count">{Math.max(left, 0)}</span>
            <span>Taking you to sign in{left > 0 ? ` in ${left}s` : '…'}</span>
          </div>
          <div className="auth-redirect-bar"><div className="auth-redirect-fill" style={{ animationDuration: `${REDIRECT_SECONDS}s` }} /></div>
          <a href="/admin/login">Go now</a>
        </div>
      )}
    </form>
  )
}
