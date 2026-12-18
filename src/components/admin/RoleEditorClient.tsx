'use client'
import { useState } from 'react'

type Perm = { id: string; label: string; group: string; requires: string[]; locked: boolean; enforcement: 'enforced' | 'partly' | 'not-yet' }
type Item = { id: string; label: string; sensitive: boolean; enforcement: string }
type Review = { operation: 'publish' | 'restore' | 'reset'; version?: number; baseVersion: number; added: Item[]; removed: Item[]; unchanged: Item[]; problems: { id?: string; problem: string }[]; affectedStaff: { id: number; name: string; email: string }[] }
type State = { role: string; version: number; live: string[]; draft: string[] | null; revision: number; history: any[] }

const NOTE = { enforced: '', partly: 'Partly enforced: other order permissions still allow order changes.', 'not-yet': 'Locked: not enforced yet.' }
const btn = 'btn btn--style-secondary btn--size-small'

export function RoleEditorClient({ name, permissions, state }: { name: string; permissions: Perm[]; state: State }) {
  const saved = state.draft ?? state.live
  const [chosen, setChosen] = useState<string[]>(saved)
  const [review, setReview] = useState<Review | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const dirty = chosen.length !== saved.length || chosen.some((id) => !saved.includes(id))
  const label = (id: string) => permissions.find((p) => p.id === id)?.label ?? id

  // Removing a permission removes what depends on it; adding one adds what it needs, and locked dependants come back.
  function toggle(id: string, on: boolean) {
    const set = new Set(chosen)
    if (on) {
      const add = (x: string) => { set.add(x); permissions.find((p) => p.id === x)?.requires.forEach(add) }
      add(id)
      for (let i = 0; i < permissions.length; i++) for (const p of permissions) if (p.locked && p.requires.length && p.requires.every((r) => set.has(r))) set.add(p.id)
    } else {
      set.delete(id)
      for (let i = 0; i < permissions.length; i++) for (const p of permissions) if (p.requires.some((r) => !set.has(r))) set.delete(p.id)
    }
    setChosen(permissions.map((p) => p.id).filter((x) => set.has(x)))
    setReview(null)
  }

  async function call(path: string, body: object) {
    setBusy(true); setMessage('')
    try {
      const r = await fetch(`/api/role-config-versions/${path}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: state.role, baseVersion: state.version, revision: state.revision, ...body }) })
      const data = await r.json().catch(() => ({}))
      if (r.ok && data.ok) return data
      setMessage([data.message || 'That did not work. Nothing was changed.', ...(data.problems ?? []).map((p: any) => `${label(p.id)}: ${p.problem}`)].join(' '))
    } catch { setMessage('No answer from the server. Reload to see whether anything changed.') } finally { setBusy(false) }
    return null
  }
  const openReview = async (operation: Review['operation'], version?: number) => {
    setReason('')
    const data = await call('review', { operation, version })
    if (data) setReview({ ...data, operation, version })
  }
  async function confirm() {
    if (!review) return
    const data = await call(review.operation, { version: review.version, reason, baseVersion: review.baseVersion })
    if (!data) return
    if (data.cleanupFailed) window.alert(`Published. Old sessions are already refused, but ${data.cleanupFailed} session record(s) could not be tidied.`)
    window.location.reload()
  }
  const list = (title: string, items: Item[]) => items.length ? (
    <><h4>{title} ({items.length})</h4><ul>{items.map((i) => <li key={i.id}>{i.label}{i.sensitive ? <strong> (sensitive)</strong> : null}</li>)}</ul></>
  ) : null

  return (
    <div>
      <p><strong>Live: version {state.version}</strong> ({name}, {state.live.length} permissions). {state.draft ? <strong>A draft is saved and is NOT live.</strong> : 'No saved draft.'}</p>
      {[...new Set(permissions.map((p) => p.group))].map((group) => (
        <fieldset key={group} style={{ marginBottom: 16 }}>
          <legend>{group}</legend>
          {permissions.filter((p) => p.group === group).map((p) => (
            <label key={p.id} style={{ display: 'block', padding: '4px 0' }}>
              <input type="checkbox" checked={chosen.includes(p.id)} disabled={p.locked || busy} onChange={(e) => toggle(p.id, e.target.checked)} />{' '}
              {p.label} <span style={{ opacity: 0.7 }}>— live: {state.live.includes(p.id) ? 'yes' : 'no'}. {p.locked && p.enforcement !== 'not-yet' ? 'Locked: every staff member has this.' : NOTE[p.enforcement]}</span>
            </label>
          ))}
        </fieldset>
      ))}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className={btn} disabled={busy || !dirty} onClick={async () => { if (await call('draft', { grants: chosen })) window.location.reload() }}>Save draft (not live)</button>
        <button type="button" className={btn} disabled={busy || !state.draft} onClick={async () => { if (await call('discard', {})) window.location.reload() }}>Discard draft</button>
        <button type="button" className={btn} disabled={busy || dirty || !state.draft} onClick={() => openReview('publish')}>Review saved draft</button>
        <button type="button" className={btn} disabled={busy} onClick={() => openReview('reset')}>Review reset to default</button>
      </div>
      <p role="status">{message}</p>
      {review ? (
        <section style={{ border: '1px solid currentColor', padding: 16 }}>
          <h3>{review.operation === 'publish' ? 'Publish draft' : review.operation === 'reset' ? 'Reset to default' : `Restore version ${review.version}`}</h3>
          {list('Added', review.added)}
          {list('Removed', review.removed)}
          <p>{review.unchanged.length} unchanged.</p>
          {!review.added.length && !review.removed.length ? <p>Nothing would change.</p> : null}
          {review.problems.length ? <ul>{review.problems.map((p, i) => <li key={i}>{label(p.id ?? '')}: {p.problem}</li>)}</ul> : null}
          <p>{review.affectedStaff.length} staff will be signed out: {review.affectedStaff.map((s) => s.name || s.email).join(', ') || 'none'}</p>
          <label style={{ display: 'block' }}>Reason (required)<textarea value={reason} maxLength={500} rows={3} style={{ display: 'block', width: '100%' }} onChange={(e) => setReason(e.target.value)} /></label>
          <button type="button" className="btn btn--style-primary btn--size-small" disabled={busy || reason.trim().length < 5 || review.problems.length > 0 || (!review.added.length && !review.removed.length)} onClick={confirm}>Confirm: make this live</button>{' '}
          <button type="button" className={btn} onClick={() => setReview(null)}>Cancel</button>
        </section>
      ) : null}
      <h3>History</h3>
      {state.history.length ? (
        <ul>{state.history.map((h) => (
          <li key={h.version} style={{ marginBottom: 8 }}>
            Version {h.version}: {h.operation} by {h.actorName}, {new Date(h.at).toISOString().slice(0, 16).replace('T', ' ')} UTC. {h.reason}{' '}
            {h.version !== state.version ? <button type="button" className={btn} disabled={busy} onClick={() => openReview('restore', h.version)}>Review restore</button> : <strong>(live)</strong>}
          </li>
        ))}</ul>
      ) : <p>Nothing published yet: the approved defaults are live (version 0).</p>}
    </div>
  )
}
