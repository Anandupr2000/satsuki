'use client'
// Shown on a back-in-stock draft. The server checks permission, stock and state; this only asks.
import React, { useState } from 'react'
import { useDocumentInfo, useFormFields, useFormModified } from '@payloadcms/ui'

const ERRORS: Record<string, string> = {
  FORBIDDEN: 'You do not have permission to send this.',
  ALREADY_SENT: 'This email has already been sent.',
  SOLD_OUT: 'This piece has sold out again, so nothing was sent.',
  UNPUBLISHED: 'This product is not published, so nothing was sent.',
  NOBODY_WAITING: 'Nobody is waiting for this piece any more.',
}

export function RestockSendButton() {
  const { id } = useDocumentInfo()
  const state = useFormFields(([f]) => f.state?.value) as string | undefined
  const waiting = useFormFields(([f]) => f.waiting?.value) as number | undefined
  const modified = useFormModified()
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  if (!id || (state !== 'draft' && !msg)) return null
  const send = async () => {
    if (!window.confirm(`Send this email to ${waiting ?? 'all'} waiting shopper(s)? Each gets a separate email.`)) return
    setBusy(true); setMsg('')
    try {
      const r = await fetch(`/api/restock-notices/${id}/send`, { method: 'POST', credentials: 'include' })
      const j = await r.json().catch(() => ({}))
      setMsg(r.ok ? `${j.sent} email(s) queued. They go out on the next scheduler run. Refresh to see the result.` : ERRORS[j.code] || 'Could not send.')
    } finally { setBusy(false) }
  }
  return (
    <div style={{ margin: '0 0 var(--base)' }}>
      {state === 'draft' ? <button type="button" onClick={send} disabled={busy || modified}>Send to {waiting ?? '…'} shopper(s)</button> : null}
      {modified && state === 'draft' ? <p>Save your changes before sending.</p> : null}
      {msg ? <p role="status">{msg}</p> : null}
    </div>
  )
}
