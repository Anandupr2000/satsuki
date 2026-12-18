'use client'
import { useEffect, useState } from 'react'

type Opt = { value: string; label: string }
type Out = { subject: string; text: string; html: string }

export function EmailPreview() {
  const [opts, setOpts] = useState<Opt[]>([])
  const [key, setKey] = useState('order-guest')
  const [out, setOut] = useState<Out | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<'html' | 'text'>('html')

  useEffect(() => {
    fetch('/store/email-preview', { credentials: 'same-origin' }).then((r) => r.json()).then((d) => setOpts(d.options || [])).catch(() => setMsg('Could not load the list.'))
  }, [])

  async function load() {
    setBusy(true); setMsg('')
    try {
      const res = await fetch(`/store/email-preview?t=${encodeURIComponent(key)}`, { credentials: 'same-origin' })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { setOut(null); setMsg(d.message || 'Could not render.') } else setOut(d)
    } catch { setMsg('The request failed. Check that the store is running.') }
    setBusy(false)
  }

  return (
    <div style={{ margin: '1rem 0 1.5rem' }}>
      <p style={{ fontWeight: 600, margin: '0 0 0.25rem' }}>Preview an email</p>
      <p style={{ margin: '0 0 0.75rem', opacity: 0.7 }}>Shows the email as it will be sent, with sample data, using the <b>saved</b> templates. Nothing is sent.</p>
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
        <select value={key} onChange={(e) => setKey(e.target.value)} style={{ padding: '0.6rem 0.8rem', minWidth: '16rem' }}>
          {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <button type="button" className="btn btn--style-primary btn--size-medium" disabled={busy} onClick={load}>{busy ? 'Rendering…' : 'Preview'}</button>
        {out && <>
          <button type="button" className="btn btn--style-secondary btn--size-medium" onClick={() => setView(view === 'html' ? 'text' : 'html')}>{view === 'html' ? 'Show plain text' : 'Show HTML'}</button>
        </>}
      </div>
      {msg && <p role="alert" style={{ marginTop: '0.75rem' }}>{msg}</p>}
      {out && (
        <div style={{ marginTop: '0.75rem' }}>
          <p style={{ margin: '0 0 0.5rem' }}><b>Subject:</b> {out.subject}</p>
          {view === 'html'
            ? <iframe title="Email preview" sandbox="" srcDoc={out.html} style={{ width: '100%', maxWidth: 680, height: 760, border: '1px solid #ccc', background: '#fff' }} />
            : <pre style={{ whiteSpace: 'pre-wrap', maxWidth: 680, padding: '1rem', border: '1px solid #ccc' }}>{out.text}</pre>}
        </div>
      )}
    </div>
  )
}
