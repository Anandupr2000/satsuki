'use client'
import { useCallback, useEffect, useState } from 'react'
import { useConfig } from '@payloadcms/ui'

// "Collections on the home page": lists EVERY collection (new ones appear here automatically), with a drag handle to set
// the order, a checkbox to show/hide it on the home page and the number of products shown. Changes save straight away
// to each collection's existing homeOrder / featuredOnHome / homeLimit fields, so the storefront needs no other change.
type Row = { id: number | string; title: string; status: string; featuredOnHome: boolean; homeOrder: number; homeLimit: number }

const STATUS: Record<string, string> = { published: 'Published', draft: 'Draft (hidden)', archived: 'Archived (hidden)' }

export function HomeCollectionsField() {
  const { config } = useConfig()
  const api = config.routes.api
  const [rows, setRows] = useState<Row[] | null>(null)
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const [note, setNote] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${api}/product-collections?limit=200&depth=0&sort=homeOrder`, { credentials: 'include' })
      const json = await res.json()
      setRows((json.docs ?? []).map((d: any) => ({ id: d.id, title: d.title, status: d.status, featuredOnHome: !!d.featuredOnHome, homeOrder: Number(d.homeOrder ?? 100), homeLimit: Number(d.homeLimit) || 4 })))
    } catch { setNote('Could not load collections.') }
  }, [api])
  useEffect(() => { void load() }, [load])

  const patch = async (id: Row['id'], data: Partial<Row>) => {
    const res = await fetch(`${api}/product-collections/${id}`, { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
    if (!res.ok) throw new Error(String(res.status))
  }

  const run = async (jobs: Promise<void>[]) => {
    setNote('Saving…')
    try { await Promise.all(jobs); setNote('Saved.') } catch { setNote('Could not save. Check you have permission to edit website content.'); void load() }
  }

  const drop = (to: number) => {
    if (!rows || dragFrom === null || dragFrom === to) { setDragFrom(null); setOver(null); return }
    const next = [...rows]
    const [moved] = next.splice(dragFrom, 1)
    next.splice(to, 0, moved)
    const renumbered = next.map((r, i) => ({ ...r, homeOrder: (i + 1) * 10 }))
    const changed = renumbered.filter((r) => rows.find((o) => o.id === r.id)?.homeOrder !== r.homeOrder)
    setRows(renumbered)
    setDragFrom(null); setOver(null)
    void run(changed.map((r) => patch(r.id, { homeOrder: r.homeOrder })))
  }

  const update = (id: Row['id'], data: Partial<Row>) => {
    setRows((rs) => rs && rs.map((r) => (r.id === id ? { ...r, ...data } : r)))
    void run([patch(id, data)])
  }

  return (
    <div className="field-type" style={{ marginBottom: 'var(--base)' }}>
      <h3 style={{ margin: '0 0 4px' }}>Collections on the home page</h3>
      <p style={{ margin: '0 0 12px', opacity: 0.7, fontSize: 13 }}>
        Drag the rows to change the order shoppers see (top = first). Tick “Show” to put a collection on the home page. New collections appear here automatically.
        Changes here save immediately. Draft and archived collections stay hidden even if ticked.
      </p>
      {rows === null && <p style={{ opacity: 0.7 }}>Loading…</p>}
      {rows?.length === 0 && <p style={{ opacity: 0.7 }}>No collections yet. Create one under Collections.</p>}
      <div style={{ display: 'grid', gap: 'calc(var(--base) / 2)' }}>
        {rows?.map((r, i) => (
          <div
            key={r.id}
            data-collection-row
            onDragOver={(e) => { e.preventDefault(); setOver(i) }}
            onDragLeave={() => setOver((o) => (o === i ? null : o))}
            onDrop={(e) => { e.preventDefault(); drop(i) }}
            style={{
              display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px',
              border: '1px solid var(--theme-elevation-150)', borderRadius: 4, background: 'var(--theme-elevation-50)',
              outline: over === i && dragFrom !== null && dragFrom !== i ? '1px dashed var(--theme-elevation-400)' : 'none',
              opacity: dragFrom === i ? 0.5 : 1,
            }}
          >
            <span
              draggable
              aria-hidden
              title="Drag to reorder"
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', String(i))
                const el = (e.currentTarget as HTMLElement).closest('[data-collection-row]')
                if (el) e.dataTransfer.setDragImage(el, 0, 0)
                setDragFrom(i)
              }}
              onDragEnd={() => { setDragFrom(null); setOver(null) }}
              style={{ cursor: 'grab', userSelect: 'none', opacity: 0.6, fontSize: 18, lineHeight: 1 }}
            >⠿</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <a href={`${config.routes.admin}/collections/product-collections/${r.id}`} style={{ fontWeight: 600 }}>{r.title}</a>
              <div style={{ fontSize: 12, opacity: 0.65 }}>{STATUS[r.status] ?? r.status}</div>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={r.featuredOnHome} onChange={(e) => update(r.id, { featuredOnHome: e.target.checked })} /> Show
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              Products
              <input
                type="number" min={1} max={12} value={r.homeLimit}
                onChange={(e) => setRows((rs) => rs && rs.map((x) => (x.id === r.id ? { ...x, homeLimit: Number(e.target.value) } : x)))}
                onBlur={(e) => { const v = Math.min(12, Math.max(1, Number(e.target.value) || 4)); update(r.id, { homeLimit: v }) }}
                style={{ width: 60 }}
              />
            </label>
          </div>
        ))}
      </div>
      <p style={{ margin: '8px 0 0', fontSize: 13, minHeight: 18, opacity: 0.7 }} aria-live="polite">{note}</p>
    </div>
  )
}
