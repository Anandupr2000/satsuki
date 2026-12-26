'use client'
// The back-in-stock settings, shown above the list of emails. The server checks permission and limits on save.
import { useEffect, useState } from 'react'

type Settings = { automatic: boolean; delayMinutes: string }
const URL = '/api/globals/restock-settings'
const read = (d: any): Settings => ({ automatic: Boolean(d?.automatic), delayMinutes: String(d?.delayMinutes ?? 30) })

export function RestockSettingsPanel() {
  const [saved, setSaved] = useState<Settings | null>(null)
  const [form, setForm] = useState<Settings | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    fetch(`${URL}?depth=0`, { credentials: 'include' })
      .then(async (r) => { if (!r.ok) throw new Error(); const s = read(await r.json()); setSaved(s); setForm(s) })
      .catch(() => setMsg('Could not load the settings. Reload the page to try again.'))
  }, [])

  if (!form) return msg ? <p role="alert">{msg}</p> : null
  const changed = JSON.stringify(form) !== JSON.stringify(saved)
  const minutes = Number(form.delayMinutes)
  const valid = Number.isInteger(minutes) && minutes >= 5 && minutes <= 1440

  const save = async () => {
    setBusy(true); setMsg('')
    try {
      const r = await fetch(URL, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ automatic: form.automatic, delayMinutes: minutes }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) { setMsg(j?.errors?.[0]?.message || 'Could not save.'); return }
      const s = read(j.result ?? j.doc ?? { ...form }); setSaved(s); setForm(s); setMsg('Saved.')
    } catch {
      setMsg('Could not save.')
    } finally { setBusy(false) }
  }

  return (
    <section aria-label="Sending settings" style={{ border: '1px solid var(--theme-elevation-150)', borderRadius: 4, padding: '1rem', marginBottom: '1.5rem' }}>
      <h4 style={{ margin: '0 0 0.75rem' }}>Sending settings</h4>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input type="checkbox" checked={form.automatic} onChange={(e) => { setForm({ ...form, automatic: e.target.checked }); setMsg('') }} />
        Send back-in-stock emails automatically
      </label>
      <p style={{ opacity: 0.7, margin: '0.25rem 0 0.75rem' }}>Off: staff press Send on each draft. On: each draft is sent by itself, after staff have been notified and the wait below has passed.</p>
      <label style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        Wait after notifying staff (minutes)
        <input type="number" min={5} max={1440} value={form.delayMinutes} onChange={(e) => { setForm({ ...form, delayMinutes: e.target.value }); setMsg('') }} style={{ width: 100, padding: '4px 8px', background: 'var(--theme-input-bg)', color: 'inherit', border: '1px solid var(--theme-elevation-150)', borderRadius: 4 }} />
      </label>
      {!valid && <p role="alert">Enter a whole number from 5 to 1440.</p>}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: '0.75rem' }}>
        <button type="button" className={`btn btn--style-primary btn--size-small${busy || !changed || !valid ? ' btn--disabled' : ''}`} style={{ margin: 0 }} disabled={busy || !changed || !valid} onClick={save}>Save settings</button>
        {msg && <span role="status">{msg}</span>}
      </div>
    </section>
  )
}
