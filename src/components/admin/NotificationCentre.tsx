'use client'
// T38 admin UI: replaces the list view of `staff-notifications`. All permission checks happen on the server (the endpoints);
// this component only shows what the server returns and sends nothing but the notification id, filter and page.
import React, { useCallback, useEffect, useState } from 'react'

type Item = { id: number | string; type: string; label: string; title: string; message: string; orderId: number | null; orderNumber: string | null; createdAt: string; lastEventAt: string; count: number; read: boolean }
type Page = { docs: Item[]; page: number; totalPages: number; totalDocs: number; emailHealth?: { stalled: boolean; overdue: number }; summary?: { type: string; label: string; unread: number }[] }
const TYPES = [['', 'All types'], ['upi_reference_submitted', 'UPI reference submitted'], ['upi_proof_uploaded', 'UPI proof uploaded'], ['order_needs_review', 'Order needs review'], ['email_delivery_failed', 'Email not delivered'], ['restock', 'Back-in-stock email']]
const API = '/api/staff-notifications'

export function NotificationCentre() {
  const [data, setData] = useState<Page | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(1)
  const [type, setType] = useState('')
  const [unread, setUnread] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const q = new URLSearchParams({ page: String(page), limit: '20' }); if (type) q.set('type', type); if (unread) q.set('unread', '1')
      const r = await fetch(`${API}/mine?${q}`, { credentials: 'include', cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.ok) throw new Error(r.status === 403 || r.status === 401 ? 'You do not have access to notifications.' : 'Could not load notifications.')
      setData(j)
    } catch (e: any) { setError(e.message || 'Could not load notifications.') } finally { setLoading(false) }
  }, [page, type, unread])
  useEffect(() => { load() }, [load])

  const act = async (path: string, body?: object) => {
    setBusy(true)
    try { const r = await fetch(`${API}${path}`, { method: 'POST', credentials: 'include', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined }); if (!r.ok) setError('That did not work. Try again.'); else await load() }
    finally { setBusy(false) }
  }
  const box: React.CSSProperties = { padding: '12px 14px', borderBottom: '1px solid var(--theme-elevation-100)', display: 'flex', gap: 12, alignItems: 'flex-start' }
  return (
    <div style={{ padding: 'calc(var(--base) * 1.5)' }}>
      <h1 style={{ marginTop: 0 }}>Notifications</h1>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <select value={type} onChange={(e) => { setPage(1); setType(e.target.value) }} aria-label="Filter by type">{TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <label><input type="checkbox" checked={unread} onChange={(e) => { setPage(1); setUnread(e.target.checked) }} /> Unread only</label>
        <button type="button" disabled={busy || !data?.docs.length} onClick={() => act('/read-all', type ? { type } : {})}>Mark all as read{type ? ' (this type)' : ''}</button>
      </div>
      {data?.emailHealth?.stalled ? (
        <p role="alert" style={{ padding: '8px 12px', background: 'var(--theme-error-100)', borderRadius: 4 }}>
          <strong>Emails are waiting and the scheduler has not picked them up for over 15 minutes.</strong> {data.emailHealth.overdue} email(s) are overdue. Check that the scheduler is calling the cron address every 1–2 minutes and that CRON_SECRET is set.
        </p>
      ) : null}
      {data?.summary?.map((x) => (
        <p key={x.type} role="status" style={{ padding: '8px 12px', background: 'var(--theme-warning-100)', borderRadius: 4 }}>
          <strong>{x.unread} unread: {x.label}.</strong> <a href="#" onClick={(e) => { e.preventDefault(); setPage(1); setType(x.type); setUnread(true) }}>Show them</a>
        </p>
      ))}
      {error && <p role="alert" style={{ color: 'var(--theme-error-500)' }}>{error}</p>}
      {loading && !data ? <p>Loading…</p> : null}
      {data && !data.docs.length && !loading ? <p>Nothing needs your attention.</p> : null}
      <div style={{ opacity: loading ? 0.6 : 1 }}>
        {data?.docs.map((n) => (
          <div key={n.id} style={{ ...box, background: n.read ? 'transparent' : 'var(--theme-elevation-50)' }}>
            <span aria-label={n.read ? 'Read' : 'Unread'} style={{ width: 10, height: 10, borderRadius: 5, marginTop: 6, background: n.read ? 'transparent' : 'var(--theme-success-500)', border: '1px solid var(--theme-elevation-300)' }} />
            <div style={{ flex: 1 }}>
              <strong>{n.title}</strong>{n.orderNumber ? ` · ${n.orderNumber}` : ''}
              <div>{n.message}</div>
              <small>{n.count > 1 ? `Latest ${new Date(n.lastEventAt).toLocaleString()} · first ${new Date(n.createdAt).toLocaleString()}` : new Date(n.createdAt).toLocaleString()}</small>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {n.orderId ? <a href={`/admin/collections/orders/${n.orderId}`}>Open order</a> : null}
              {n.type === 'approval_requested' ? <a href="/admin/approvals">Open My Approvals</a> : null}
              {n.type === 'restock' ? <a href="/admin/collections/restock-notices?where[state][equals]=draft">Open drafts</a> : null}
              {n.type === 'system_error' ? <a href="/admin/collections/error-events">Open Errors</a> : null}
              <button type="button" disabled={busy} onClick={() => act(`/${n.id}/${n.read ? 'unread' : 'read'}`)}>{n.read ? 'Mark unread' : 'Mark read'}</button>
            </div>
          </div>
        ))}
      </div>
      {data && data.totalPages > 1 ? (
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 16 }}>
          <button type="button" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {data.page} of {data.totalPages}</span>
          <button type="button" disabled={page >= data.totalPages || loading} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      ) : null}
    </div>
  )
}
