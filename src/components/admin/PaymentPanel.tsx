'use client'
import { useCallback, useEffect, useState } from 'react'

type Status = {
  master: boolean; active: string; legacyEnvCheckout: boolean; webhookUrl: string; checkoutAvailable: boolean
  methods: { id: string; configured: boolean; enabled: boolean; displayEnabled: boolean; executable: boolean; ready: boolean; reason: string }[]
  stripeMode: string; razorpayMode: string
  credentialSets: { provider: string; mode: string; revisionId: number | null }[]
  revisions: { id: number; provider: string; mode: string; status: string; source: string; keyHint: string; accountId: string | null; createdAt: string; verifiedAt: string | null; lastTestOk: boolean | null; lastTestMessage: string | null; outstandingOrders: number; canRetire: boolean }[]
}
const NAMES: Record<string, string> = { stripe: 'Stripe', razorpay: 'Razorpay', upi_qr: 'Direct UPI QR' }
const box = { border: '1px solid var(--theme-elevation-150, #ccc)', padding: '0.75rem 1rem', margin: '0 0 1rem' } as const

export function PaymentPanel() {
  const [s, setS] = useState<Status | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState('')

  const load = useCallback(async () => {
    const res = await fetch('/store/admin/payments', { credentials: 'same-origin' })
    if (!res.ok) { setMsg('Could not load payment status.'); return }
    setS(await res.json())
  }, [])
  useEffect(() => { load() }, [load])

  async function post(body: Record<string, unknown>, key: string) {
    setBusy(key); setMsg('')
    try {
      const res = await fetch('/store/admin/payments', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const data = await res.json().catch(() => ({}))
      setMsg(data.message || (res.ok ? 'Done.' : 'Request failed.'))
      await load()
    } catch { setMsg('The request failed.') }
    setBusy('')
  }

  if (!s) return <p role="status">{msg || 'Loading payment status…'}</p>
  return (
    <div style={{ margin: '1rem 0 1.5rem' }}>
      <div style={{ ...box, borderColor: s.master ? undefined : '#a3392f' }} role="status">
        <strong>Global switch: {s.master ? 'ON' : 'OFF (checkout shut down)'}</strong>
        <p style={{ margin: '0.25rem 0 0' }}>
          {s.master ? (s.checkoutAvailable ? 'New checkouts can start.' : 'The switch is on, but no payment method is ready, so new checkouts are blocked.')
            : 'No new checkout can start, whatever the individual methods say. Saved settings are kept. Unfinished payments, webhooks, expiry and tracking keep working.'}
        </p>
        {s.legacyEnvCheckout && <p style={{ margin: '0.25rem 0 0' }}>Migration: new checkouts still use the old STRIPE_* environment variables until you untick that option on the Checkout tab.</p>}
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: '1rem' }}>
        <caption style={{ textAlign: 'left', fontWeight: 600, marginBottom: '0.4rem' }}>Methods (saved settings)</caption>
        <thead><tr>{['Method', 'Configured', 'Enabled', 'Shown', 'Can take payment', 'Why not'].map((h) => <th key={h} style={{ textAlign: 'left', padding: '0.25rem' }}>{h}</th>)}</tr></thead>
        <tbody>
          {s.methods.map((m) => (
            <tr key={m.id}>
              <td style={{ padding: '0.25rem' }}>{NAMES[m.id] || m.id}</td>
              <td>{m.configured ? 'Yes' : 'No'}</td><td>{m.enabled ? 'Yes' : 'No'}</td><td>{m.displayEnabled ? 'Yes' : 'No'}</td>
              <td><strong>{m.ready ? 'Yes' : 'No'}</strong>{!m.executable ? ' (configuration only)' : ''}</td><td>{m.ready ? '' : m.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div style={box}>
        <p style={{ margin: 0, fontWeight: 600 }}>Stripe webhook</p>
        <p style={{ margin: '0.25rem 0' }}>Add this endpoint in the Stripe dashboard (same mode as your keys) and paste its signing secret above. Listen for checkout.session.completed, async_payment_succeeded, async_payment_failed and expired. The store does not register it for you.</p>
        <code>{s.webhookUrl}</code>
      </div>

      <div style={box}>
        <p style={{ margin: 0, fontWeight: 600 }}>Check saved credentials (read-only, no charge)</p>
        <p style={{ margin: '0.25rem 0 0.5rem' }}>Save first, then test. A passing test does not prove webhooks are delivered: send a test event from Stripe too.</p>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {s.credentialSets.filter((c) => c.revisionId).map((c) => (
            <button key={c.provider + c.mode} type="button" className="btn btn--style-secondary btn--size-medium" disabled={Boolean(busy)} onClick={() => post({ action: 'test', provider: c.provider, mode: c.mode }, c.provider + c.mode)}>
              {busy === c.provider + c.mode ? 'Testing…' : `Test ${NAMES[c.provider]} ${c.mode}`}
            </button>
          ))}
          {!s.credentialSets.some((c) => c.revisionId) && <span>No credentials saved yet.</span>}
        </div>
      </div>

      <div style={box}>
        <p style={{ margin: 0, fontWeight: 600 }}>Credential revisions</p>
        <p style={{ margin: '0.25rem 0 0.5rem' }}>Older revisions stay so unfinished payments keep working. Retire one only when nothing depends on it.</p>
        {s.revisions.length === 0 && <p>None yet.</p>}
        <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>
          {s.revisions.map((r) => (
            <li key={r.id} style={{ marginBottom: '0.35rem' }}>
              {NAMES[r.provider]} {r.mode} {r.keyHint} · {r.status}{r.source === 'env_import' ? ' · imported from environment' : ''} · {r.verifiedAt ? 'tested OK' : 'not tested'}{r.accountId ? ` · ${r.accountId}` : ''} · {r.outstandingOrders} unresolved order(s)
              {r.canRetire && (
                <button type="button" style={{ marginLeft: '0.5rem' }} disabled={Boolean(busy)} onClick={() => { if (window.confirm('Retire this revision? Payments that still need it could no longer be checked.')) post({ action: 'retire', revisionId: r.id, confirm: 'RETIRE' }, 'r' + r.id) }}>Retire</button>
              )}
            </li>
          ))}
        </ul>
      </div>
      {msg && <p role="status">{msg}</p>}
    </div>
  )
}
