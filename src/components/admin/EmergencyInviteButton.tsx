'use client'
// Invites the protected emergency Super Administrator. Only one can exist; the server refuses a second.
import React, { useState } from 'react'

export function EmergencyInviteButton() {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const send = async () => {
    setBusy(true); setMsg(null)
    try {
      const r = await fetch('/api/users/emergency-invite', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || j.ok === false) setMsg({ ok: false, text: j.message || 'Could not send the invitation.' })
      else if (j.status === 'invited') { setMsg({ ok: true, text: j.emailed ? 'Invitation sent. It is valid for 24 hours.' : 'Account created, but the email could not be sent. Check Email settings, then use Resend invitation on that user.' }); setEmail('') }
      else if (j.status === 'exists') setMsg({ ok: false, text: 'An emergency account already exists.' })
      else setMsg({ ok: false, text: j.reason || 'The invitation was refused.' })
    } finally { setBusy(false) }
  }
  return (
    <div style={{ margin: '0' }}>
      <button type="button" className="btn btn--style-primary btn--size-small"  onClick={() => { setOpen(!open); setMsg(null) }}>Invite emergency Super Admin</button>
      {open ? (
        <div style={{ marginTop: 12, display: 'grid', gap: 8, maxWidth: 360 }}>
          <p style={{ margin: 0 }}>A protected Super Administrator for emergencies only. It cannot be demoted or deactivated, and each sign-in alerts the other Super Admins. Only one can exist.</p>
          <input type="email" placeholder="Email address" value={email} onChange={(e) => setEmail(e.target.value)} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={send} disabled={busy || !email.trim()}>Send invitation</button>
            <button type="button" onClick={() => setOpen(false)} disabled={busy}>Close</button>
          </div>
        </div>
      ) : null}
      {msg ? <p role="status" style={{ color: msg.ok ? undefined : 'var(--theme-error-500)' }}>{msg.text}</p> : null}
    </div>
  )
}
