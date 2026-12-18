'use client'
import { useState } from 'react'

const ROLES = [['storeManager', 'Store Manager'], ['financeManager', 'Finance Manager'], ['orderManager', 'Order Manager'], ['contentManager', 'Content Manager'], ['superAdmin', 'Super Administrator']]

export function StaffInviteClient() {
  const [f, setF] = useState({ name: '', email: '', role: 'orderManager', mode: 'invite', designation: '' })
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [temp, setTemp] = useState('')
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value })

  async function submit(e: any) {
    e.preventDefault(); setBusy(true); setMsg(''); setTemp('')
    try {
      const r = await fetch('/api/users/invite', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, confirmSuperAdmin: confirm }) })
      const d = await r.json().catch(() => ({}))
      if (d.ok) {
        setMsg(d.mode === 'invite' ? (d.emailed ? 'Invitation sent.' : 'Account created, but the email could not be sent. Resend it from the staff record.') : 'Account created. Give the temporary password to the person privately; it is shown once.')
        if (d.temporaryPassword) setTemp(d.temporaryPassword)
        setF({ ...f, name: '', email: '', designation: '' }); setConfirm(false)
      } else setMsg(d.message || 'Not allowed.')
    } finally { setBusy(false) }
  }

  const row = { display: 'block', margin: '12px 0' } as const
  return (
    <form onSubmit={submit}>
      <label style={row}>Name<br /><input required value={f.name} onChange={set('name')} /></label>
      <label style={row}>Email<br /><input required type="email" value={f.email} onChange={set('email')} /></label>
      <label style={row}>Job title (optional)<br /><input value={f.designation} onChange={set('designation')} /></label>
      <label style={row}>Role<br /><select value={f.role} onChange={set('role')}>{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label style={row}>How they get access<br /><select value={f.mode} onChange={set('mode')}><option value="invite">Email invitation (recommended)</option><option value="temporary">Temporary password</option></select></label>
      {f.role === 'superAdmin' && <label style={row}><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> I confirm appointing a Super Administrator.</label>}
      <button className="btn btn--style-primary btn--size-medium" disabled={busy}>{busy ? 'Working…' : 'Create and send'}</button>
      <p role="status" aria-live="polite">{msg}</p>
      {temp && <p>Temporary password (shown once): <code>{temp}</code></p>}
    </form>
  )
}
