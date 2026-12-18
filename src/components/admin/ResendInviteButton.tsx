'use client'
// Shown on a staff record that has not finished setting up. The server checks permission and state.
import React, { useState } from 'react'
import { useDocumentInfo, useFormFields } from '@payloadcms/ui'

export function ResendInviteButton() {
  const { id } = useDocumentInfo()
  const state = useFormFields(([f]) => f.onboardingState?.value) as string | undefined
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  if (!id || state !== 'pending') return null
  const send = async () => {
    if (!window.confirm('This replaces the earlier invitation or temporary password, which will stop working. Continue?')) return
    setBusy(true); setMsg('')
    try {
      const r = await fetch(`/api/users/${id}/resend-invite`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) setMsg(j.message || 'Could not resend.')
      else if (j.temporaryPassword) setMsg(`New temporary password (shown once, give it privately): ${j.temporaryPassword}`)
      else setMsg(j.emailed ? 'Invitation sent.' : 'A new invitation was created, but the email could not be sent. Check Email settings (Provider) and try again.')
    } finally { setBusy(false) }
  }
  return (
    <div style={{ margin: '0 0 var(--base)' }}>
      <button type="button" onClick={send} disabled={busy}>Resend invitation</button>
      {msg ? <p role="status">{msg}</p> : null}
    </div>
  )
}
