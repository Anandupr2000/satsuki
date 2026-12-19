'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

type Result = { ok: boolean; id?: number | string; occurrences?: number; severity?: string; sheetState?: string; code?: string }

const SHEET: Record<string, string> = {
  pending: 'waiting to be sent to the sheet (the scheduler sends it within a few minutes)',
  processing: 'being sent to the sheet now',
  sent: 'sent to the sheet',
  skipped: 'not sent to the sheet (info is never sent)',
  dead: 'failed to reach the sheet too many times (see the row)',
}

/** "Send test error" on the Errors list: records one harmless error through the real pipeline, then shows what happened to it. */
export function ErrorTestButton() {
  const router = useRouter()
  const [severity, setSeverity] = useState('warning')
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<Result | null>(null)

  async function send() {
    setBusy(true); setRes(null)
    try {
      const r = await fetch('/api/error-events/test', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ severity }) })
      setRes(await r.json().catch(() => ({ ok: false, code: 'BAD_RESPONSE' })))
      router.refresh()
    } catch { setRes({ ok: false, code: 'NETWORK' }) }
    setBusy(false)
  }

  return (
    <div style={{ margin: '0 var(--gutter-h)' }}>
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn--style-primary btn--size-small" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send test error'}</button>
        <select aria-label="Test error severity" value={severity} onChange={(e) => setSeverity(e.target.value)} disabled={busy} style={{ padding: '0.35rem 0.5rem' }}>
          <option value="info">info</option>
          <option value="warning">warning</option>
          <option value="error">error</option>
        </select>
      </div>
      {res && (
        <p role="status" style={{ margin: '0.5rem 0 0', opacity: 0.85 }}>
          {res.ok
            ? `Stored in the Errors collection (seen ${res.occurrences} time${res.occurrences === 1 ? '' : 's'}); ${SHEET[String(res.sheetState)] ?? res.sheetState}.`
            : `The test error was not stored (${res.code ?? 'unknown'}). Check the server log.`}
        </p>
      )}
    </div>
  )
}
