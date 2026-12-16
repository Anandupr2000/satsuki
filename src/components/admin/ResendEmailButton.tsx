'use client'
// Shown on an email-outbox document. The server decides everything (permission, state, limits); this only asks.
import React, { useState } from 'react'
import { useDocumentInfo, useFormFields } from '@payloadcms/ui'

export function ResendEmailButton() {
  const { id } = useDocumentInfo()
  const state = useFormFields(([f]) => f.state?.value) as string | undefined
  const possiblySent = useFormFields(([f]) => f.possiblySent?.value) as boolean | undefined
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  if (!id || !['failed', 'exhausted', 'on_hold'].includes(String(state))) return null
  const send = async () => {
    const risky = Boolean(possiblySent)
    if (risky && !window.confirm('An earlier attempt may already have reached the customer. Resending could deliver a second copy. Resend anyway?')) return
    setBusy(true); setMsg('')
    try {
      const r = await fetch(`/api/email-outbox/${id}/resend`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirmDuplicateRisk: risky }) })
      const j = await r.json().catch(() => ({}))
      setMsg(r.ok ? 'Queued. It will go out on the next scheduler run (within a couple of minutes). Refresh to see the result.' : ({ FORBIDDEN: 'Only a Super Admin can resend emails.', RESEND_LIMIT: 'This email has already been resent 3 times.', NOT_RESENDABLE: 'This email can no longer be resent.', INVALID_RECIPIENT: 'The address is not valid, so it cannot be resent.' } as any)[j.code] || 'Could not resend.')
    } finally { setBusy(false) }
  }
  return (
    <div style={{ margin: '0 0 var(--base)' }}>
      <button type="button" onClick={send} disabled={busy}>{state === 'on_hold' ? 'Retry now' : 'Resend this email'}</button>
      {msg ? <p role="status">{msg}</p> : null}
    </div>
  )
}
