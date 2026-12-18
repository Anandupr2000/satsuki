'use client'
import { cn } from '@/lib/ui'
import { useState } from 'react'

// Confirms a newly approved staff email address. Opening the page changes nothing; this button uses the single-use code.
export function StaffVerifyEmail({ token }: { token: string }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  async function go() {
    setBusy(true)
    try {
      const r = await fetch('/api/users/email-change/verify', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) })
      const j = await r.json().catch(() => ({}))
      setMsg(r.ok && j.ok !== false ? { ok: true, text: 'Your new email address is confirmed. You have been signed out everywhere; sign in with the new address.' } : { ok: false, text: 'This link is no longer valid. It may have expired or been used. Ask for a new request if you still need the change.' })
    } catch { setMsg({ ok: false, text: 'Could not reach the server. Please try again.' }) }
    setBusy(false)
  }
  return (
    <div>
      <p role="status" className={cn('auth-status--tall', msg?.ok ? 'text-ok' : 'text-error')}>{msg?.text ?? ''}</p>
      <button className="btn btn-block" onClick={go} disabled={busy || msg?.ok === true}>{busy ? 'Please wait' : 'Confirm my new email address'}</button>
      {msg?.ok && <p><a href="/admin/login">Go to sign in</a></p>}
    </div>
  )
}
