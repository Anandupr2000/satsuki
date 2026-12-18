'use client'
import { useState } from 'react'

const ROLES: [string, string, string][] = [
  ['storeManager', 'Store Manager', 'Manages products, collections and store settings.'],
  ['financeManager', 'Finance Manager', 'Manages payments, refunds and payouts.'],
  ['orderManager', 'Order Manager', 'Manages orders, shipments, and returns.'],
  ['contentManager', 'Content Manager', 'Edits site content, pages and media.'],
  ['superAdmin', 'Super Administrator', 'Full access, including staff and settings.'],
]

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
)
const USER_PLUS = 'M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M8.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M22 11h-6'
const CLOCK = 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2'
const SHIELD = 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4'
const SEND = 'M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z'

/** Invite-staff form. Rendered inside the Users-page popup. Posts to /api/users/invite (the server enforces all permissions). */
export function StaffInviteClient({ onClose, onDone }: { onClose?: () => void; onDone?: () => void }) {
  const [f, setF] = useState({ name: '', email: '', role: 'orderManager', mode: 'invite', designation: '' })
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [ok, setOk] = useState(false)
  const [temp, setTemp] = useState('')
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value })
  const roleHint = ROLES.find((r) => r[0] === f.role)?.[2]

  async function submit(e: any) {
    e.preventDefault(); setBusy(true); setMsg(''); setTemp(''); setOk(false)
    try {
      const r = await fetch('/api/users/invite', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, confirmSuperAdmin: confirm }) })
      const d = await r.json().catch(() => ({}))
      if (d.ok) {
        setOk(true)
        setMsg(d.mode === 'invite' ? (d.emailed ? 'Invitation sent.' : 'Account created, but the email could not be sent. Resend it from the staff record.') : 'Account created. Give the temporary password to the person privately; it is shown once.')
        if (d.temporaryPassword) setTemp(d.temporaryPassword)
        setF({ ...f, name: '', email: '', designation: '' }); setConfirm(false)
        onDone?.()
      } else setMsg(d.message || 'Not allowed.')
    } finally { setBusy(false) }
  }

  const modes = [
    ['invite', 'Email invitation', 'Recommended · Sends 24h link'],
    ['temporary', 'Temporary password', 'Shown once · Give it privately'],
  ]
  return (
    <form className="sat-invite" onSubmit={submit}>
      <header className="sat-invite__head">
        <span className="sat-invite__icon"><Icon d={USER_PLUS} /></span>
        <div>
          <h2 className="sat-invite__title">Invite staff <span className="sat-invite__chip"><Icon d={CLOCK} />24h single-use</span></h2>
          <p className="sat-invite__sub">New staff accounts are created here only. The person chooses their own password from the invitation email (valid 24 hours, single use).</p>
        </div>
      </header>

      <div className="sat-invite__body">
        <div className="sat-invite__grid">
          <label className="sat-invite__field">Name<input required placeholder="Aarav Mehta" value={f.name} onChange={set('name')} /></label>
          <label className="sat-invite__field">Email<input required type="email" placeholder="aarav@satsuki.studio" value={f.email} onChange={set('email')} /></label>
          <label className="sat-invite__field">Job title (optional)<input placeholder="Fulfillment Lead" value={f.designation} onChange={set('designation')} /></label>
          <div className="sat-invite__field">
            <label htmlFor="sat-invite-role">Role</label>
            <select id="sat-invite-role" value={f.role} onChange={set('role')}>{ROLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            <span className="sat-invite__hint">{roleHint}</span>
          </div>
        </div>

        <fieldset className="sat-invite__modes">
          <legend>How they get access</legend>
          {modes.map(([v, label, sub]) => (
            <label key={v} className={`sat-invite__mode${f.mode === v ? ' is-on' : ''}`}>
              <input type="radio" name="mode" value={v} checked={f.mode === v} onChange={set('mode')} />
              <span className="sat-invite__mode-label">{label}</span>
              <span className="sat-invite__mode-sub">{sub}</span>
            </label>
          ))}
        </fieldset>

        {f.role === 'superAdmin' && <label className="sat-invite__confirm"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> I confirm appointing a Super Administrator.</label>}
        <p role="status" aria-live="polite" className={`sat-invite__msg${ok ? ' is-ok' : ''}`}>{msg}</p>
        {temp && <p className="sat-invite__temp">Temporary password (shown once): <code>{temp}</code></p>}
      </div>

      <footer className="sat-invite__foot">
        <span className="sat-invite__note"><Icon d={SHIELD} />{f.mode === 'invite' ? 'Passwordless setup · Single-use token' : 'Must be changed at first sign-in'}</span>
        <span className="sat-invite__actions">
          {onClose && <button type="button" className="sat-invite__cancel" onClick={onClose}>{ok ? 'Close' : 'Cancel'}</button>}
          <button className="sat-invite__submit" disabled={busy}><Icon d={SEND} />{busy ? 'Working…' : f.mode === 'invite' ? 'Create and send' : 'Create account'}</button>
        </span>
      </footer>
    </form>
  )
}
