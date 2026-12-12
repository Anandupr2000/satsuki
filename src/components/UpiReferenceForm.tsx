'use client'
import { useState } from 'react'
import styles from './PayUpi.module.css'

type Text = { referenceLabel: string; referenceHelp: string; submitLabel: string; receivedHeading: string; receivedBody: string }

/** Records the shopper's UPI reference (UTR). It never confirms payment; staff do that after checking the bank. */
export function UpiReferenceForm({ orderNumber, text, initialMasked, proofMode, hasProof }: { orderNumber: string; text: Text; initialMasked: string | null; proofMode: 'off' | 'optional' | 'required'; hasProof: boolean }) {
  const [masked, setMasked] = useState<string | null>(initialMasked)
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const digits = value.replace(/\D/g, '')
  const [file, setFile] = useState<File | null>(null)
  const [proofSaved, setProofSaved] = useState(hasProof)
  const needsProof = proofMode === 'required' && !proofSaved && !file

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true); setError('')
    try {
      if (file) {
        const fd = new FormData()
        fd.set('order', orderNumber); fd.set('file', file)
        const up = await fetch('/store/upi-proof', { method: 'POST', body: fd })
        if (!up.ok) { const d = await up.json().catch(() => ({})); setError(d.message || 'We could not upload the screenshot.'); setBusy(false); return }
        setProofSaved(true); setFile(null)
      }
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
      <div className={styles.done} role="status">
        <h3>{text.receivedHeading}</h3>
        <p>{text.receivedBody}</p>
        <p className="muted">Reference {masked}</p>
        <button type="button" className="link" onClick={() => setEditing(true)}>Entered it wrongly? Change it</button>
      </div>
    )
  }
  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor="upi-ref" className={styles.label}>{text.referenceLabel}</label>
      <p id="upi-ref-help" className={styles.help}>{text.referenceHelp}</p>
      <input id="upi-ref" name="reference" className={styles.ref} inputMode="numeric" autoComplete="off" placeholder="000000000000" maxLength={20} value={value} onChange={(e) => setValue(e.target.value)} aria-describedby="upi-ref-help upi-ref-err" aria-invalid={Boolean(error)} required />
      {proofMode !== 'off' && (
        <div style={{ marginTop: '1rem' }}>
          <label htmlFor="upi-proof" className={styles.label}>Payment screenshot{proofMode === 'required' ? '' : ' (optional)'}</label>
          <p className={styles.help}>{proofSaved ? 'Screenshot received. You can choose another to replace it.' : 'A screenshot of the payment success screen helps us find your payment faster. It does not confirm the payment by itself.'}</p>
          <input id="upi-proof" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { const f = e.target.files?.[0] ?? null; if (f && f.size > 5 * 1024 * 1024) { setError('The screenshot must be an image under 5 MB.'); e.target.value = ''; setFile(null) } else { setError(''); setFile(f) } }} />
        </div>
      )}
      <p id="upi-ref-err" className="err" role="alert">{error}</p>
      <button className={`btn wide ${styles.submit}`} type="submit" disabled={busy || digits.length < 12 || needsProof}>{busy ? 'Saving…' : text.submitLabel}</button>
      {needsProof && <p className={styles.help}>Add your payment screenshot to continue.</p>}
      {digits.length > 0 && digits.length < 12 && <p className={styles.help}>{12 - digits.length} more digits needed.</p>}
    </form>
  )
}
