'use client'
import { useState } from 'react'

type Text = { referenceLabel: string; referenceHelp: string; submitLabel: string; receivedHeading: string; receivedBody: string }

/** Records the shopper's UPI reference (UTR). It never confirms payment; staff do that after checking the bank. */
export function UpiReferenceForm({ orderNumber, text, initialMasked }: { orderNumber: string; text: Text; initialMasked: string | null }) {
  const [masked, setMasked] = useState<string | null>(initialMasked)
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      const res = await fetch('/store/upi-reference', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ order: orderNumber, reference: value }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setError(data.message || 'We could not save that. Please try again.'); setBusy(false); return }
      setMasked(data.masked); setEditing(false); setValue('')
    } catch {
      setError('We could not reach the shop. Please try again.')
    }
    setBusy(false)
  }

  if (masked && !editing) {
    return (
      <div role="status">
        <h2>{text.receivedHeading}</h2>
        <p>{text.receivedBody}</p>
        <p className="muted">Reference {masked}</p>
        <button type="button" className="link" onClick={() => setEditing(true)}>Entered it wrongly? Change it</button>
      </div>
    )
  }
  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor="upi-ref"><strong>{text.referenceLabel}</strong></label>
      <p id="upi-ref-help" className="muted">{text.referenceHelp}</p>
      <input id="upi-ref" name="reference" inputMode="numeric" autoComplete="off" maxLength={20} value={value} onChange={(e) => setValue(e.target.value)} aria-describedby="upi-ref-help upi-ref-err" aria-invalid={Boolean(error)} required />
      <p id="upi-ref-err" className="err" role="alert">{error}</p>
      <button className="btn wide" type="submit" disabled={busy || value.replace(/\D/g, '').length < 12}>{text.submitLabel}</button>
    </form>
  )
}
