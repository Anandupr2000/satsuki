'use client'
import { useCallback, useEffect, useState } from 'react'

type Row = { id: string | number; status: string; requesterName: string; reason?: string; reviewNote?: string; newEmail?: string; requestedAt: string; expiresAt: string; verifyExpiresAt?: string | null; canReview: boolean; canCancel: boolean }
type Tab = 'review' | 'mine' | 'history'
const when = (s?: string | null) => (s ? new Date(s).toLocaleString() : '')
const WORDS: Record<string, string> = { pending: 'Waiting for review', approved: 'Approved: confirm the new address from its inbox', rejected: 'Not approved', cancelled: 'Withdrawn', expired: 'Expired', completed: 'Done', failed: 'Could not be completed' }

async function call(path: string, body?: unknown, method = 'POST') {
  const r = await fetch('/api/users' + path, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  return r.json().catch(() => ({ ok: false, message: 'Unexpected answer.' }))
}

export function MyApprovalsClient({ canReview }: { canReview: boolean }) {
  const tabs: [Tab, string][] = [...(canReview ? [['review', 'Needs my review'] as [Tab, string]] : []), ['mine', 'My requests'], ['history', 'History']]
  const [tab, setTab] = useState<Tab>(tabs[0][0])
  const [rows, setRows] = useState<Row[]>([])
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [f, setF] = useState({ newEmail: '', reason: '' })
  const load = useCallback(async () => { const d = await call(`/approvals?tab=${tab}`, undefined, 'GET'); setRows(d.ok ? d.docs : []) }, [tab])
  useEffect(() => { void load() }, [load])

  async function act(path: string, body?: unknown, done = 'Done.') {
    setBusy(true); setMsg('')
    const d = await call(path, body)
    setMsg(d.ok ? done : d.message || 'Not allowed.')
    setBusy(false); if (d.ok) await load()
  }
  async function submit(e: any) {
    e.preventDefault()
    await act('/email-change/request', f, 'Request sent. Another Super Administrator must approve it.')
    setF({ newEmail: '', reason: '' })
  }

  return (
    <div>
      <div role="tablist" style={{ display: 'flex', gap: 8, margin: '12px 0' }}>
        {tabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} disabled={tab === k} onClick={() => { setTab(k); setMsg('') }}>{l}</button>)}
      </div>
      {msg && <p role="status">{msg}</p>}
      {tab === 'mine' && (
        <form onSubmit={submit} style={{ margin: '12px 0 24px', padding: 12, border: '1px solid #ccc' }}>
          <strong>Change my sign-in email</strong>
          <p>Another Super Administrator must approve it. Then you confirm the new address from its inbox within 24 hours. Your current address works until then. You will be signed out everywhere when it changes.</p>
          <label style={{ display: 'block', margin: '8px 0' }}>New email<br /><input type="email" required value={f.newEmail} onChange={(e) => setF({ ...f, newEmail: e.target.value })} /></label>
          <label style={{ display: 'block', margin: '8px 0' }}>Reason<br /><input required minLength={5} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
          <button disabled={busy}>Send request</button>
        </form>
      )}
      {!rows.length && <p>Nothing here.</p>}
      {rows.map((r) => (
        <div key={r.id} style={{ borderTop: '1px solid #ddd', padding: '10px 0' }}>
          <div><strong>Staff email change</strong> · {WORDS[r.status] ?? r.status}</div>
          <div>From {r.requesterName || 'a staff member'}{r.newEmail ? ` · new address ${r.newEmail}` : ''}</div>
          {r.reason && <div>Reason: {r.reason}</div>}
          {r.reviewNote && <div>Note: {r.reviewNote}</div>}
          <div style={{ fontSize: 13, opacity: 0.75 }}>Asked {when(r.requestedAt)} · {r.status === 'approved' ? `confirm before ${when(r.verifyExpiresAt)}` : `review before ${when(r.expiresAt)}`}</div>
          {r.canReview && <RowActions busy={busy} onApprove={() => act(`/approvals/${r.id}/approve`, {}, 'Approved. The new address was sent a confirmation link.')} onReject={(note) => act(`/approvals/${r.id}/reject`, { note }, 'Rejected.')} />}
          {r.canCancel && <button type="button" disabled={busy} onClick={() => act(`/approvals/${r.id}/cancel`, {}, 'Request withdrawn.')}>Withdraw request</button>}
        </div>
      ))}
    </div>
  )
}

function RowActions({ busy, onApprove, onReject }: { busy: boolean; onApprove: () => void; onReject: (note: string) => void }) {
  const [note, setNote] = useState('')
  return (
    <div style={{ marginTop: 8 }}>
      <button type="button" disabled={busy} onClick={onApprove}>Approve</button>{' '}
      <input placeholder="Reason, if rejecting" value={note} onChange={(e) => setNote(e.target.value)} />{' '}
      <button type="button" disabled={busy || note.trim().length < 5} onClick={() => onReject(note)}>Reject</button>
    </div>
  )
}
