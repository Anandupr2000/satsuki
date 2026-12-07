'use client'
import { useState } from 'react'

export function EmailTest() {
  const [to, setTo] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function send() {
    setBusy(true)
    setMsg('')
    try {
      const res = await fetch('/store/admin/test-email', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to }),
      })
      const data = await res.json().catch(() => ({}))
      setMsg(data.message || (res.ok ? 'Sent.' : 'Could not send.'))
    } catch {
      setMsg('The request failed. Check that the store is running.')
    }
    setBusy(false)
  }

  return (
    <div style={{ margin: '1rem 0 1.5rem' }}>
      <p style={{ fontWeight: 600, margin: '0 0 0.25rem' }}>Send a test email</p>
      <p style={{ margin: '0 0 0.75rem', opacity: 0.7 }}>Save your settings first, then send a test to an address you can open.</p>
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <input
          type="email"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          placeholder="you@example.com"
          style={{ padding: '0.6rem 0.8rem', minWidth: '16rem' }}
        />
        <button type="button" className="btn btn--style-primary btn--size-medium" disabled={busy || !to} onClick={send}>
          {busy ? 'Sending…' : 'Send test email'}
        </button>
      </div>
      {msg && <p role="status" style={{ marginTop: '0.75rem' }}>{msg}</p>}
    </div>
  )
}