'use client'
// Change role / deactivate / reactivate on a staff record. Each needs a reason, which is saved in the history and audit log.
// The server checks permission and every safety rule; this only collects the input.
import React, { useState } from 'react'
import { useDocumentInfo, useFormFields } from '@payloadcms/ui'

const ROLE_OPTIONS = [
  ['superAdmin', 'Super Administrator'], ['storeManager', 'Store Manager'], ['financeManager', 'Finance Manager'],
  ['orderManager', 'Order Manager'], ['contentManager', 'Content Manager'],
] as const

export function StaffAccessActions() {
  const { id } = useDocumentInfo()
  const role = useFormFields(([f]) => f.role?.value) as string | undefined
  const status = useFormFields(([f]) => f.status?.value) as string | undefined
  const [open, setOpen] = useState<'role' | 'status' | null>(null)
  const [newRole, setNewRole] = useState('')
  const [reason, setReason] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  if (!id) return null
  const nextStatus = status === 'inactive' ? 'active' : 'inactive'
  const close = () => { setOpen(null); setReason(''); setConfirm(false); setNewRole('') }
  const submit = async () => {
    setBusy(true); setMsg(null)
    const body = open === 'role' ? { role: newRole, reason, confirmSuperAdmin: confirm } : { status: nextStatus, reason }
    try {
      const r = await fetch(`/api/users/${id}/${open}`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || j.ok === false) setMsg({ ok: false, text: j.message || 'Could not save the change.' })
      else { setMsg({ ok: true, text: j.changed === false ? 'Nothing needed changing.' : 'Saved. Reloading…' }); if (j.changed !== false) setTimeout(() => window.location.reload(), 800) }
    } finally { setBusy(false) }
  }
  return (
    <div style={{ margin: '0 0 var(--base)' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" onClick={() => { setOpen('role'); setMsg(null) }}>Change role</button>
        <button type="button" onClick={() => { setOpen('status'); setMsg(null) }}>{nextStatus === 'inactive' ? 'Deactivate' : 'Reactivate'}</button>
      </div>
      {open ? (
        <div style={{ marginTop: 12, display: 'grid', gap: 8, maxWidth: 360 }}>
          {open === 'role' ? (
            <select value={newRole} onChange={(e) => setNewRole(e.target.value)}>
              <option value="">New role…</option>
              {ROLE_OPTIONS.filter(([v]) => v !== role).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          ) : <p style={{ margin: 0 }}>{nextStatus === 'inactive' ? 'This ends their sessions and blocks sign-in.' : 'They will need to sign in again.'}</p>}
          <textarea rows={3} placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
          {open === 'role' && newRole === 'superAdmin' ? <label><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> I confirm this person becomes a Super Administrator</label> : null}
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={submit} disabled={busy || !reason.trim() || (open === 'role' && !newRole)}>Confirm</button>
            <button type="button" onClick={close} disabled={busy}>Cancel</button>
          </div>
        </div>
      ) : null}
      {msg ? <p role="status" style={{ color: msg.ok ? undefined : 'var(--theme-error-500)' }}>{msg.text}</p> : null}
    </div>
  )
}
