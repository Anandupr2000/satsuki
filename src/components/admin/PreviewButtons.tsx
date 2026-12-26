'use client'

import { useDocumentInfo } from '@payloadcms/ui'
import { useEffect, useId, useState } from 'react'
import { createPortal } from 'react-dom'
import type { PreviewLink } from './PagePreview'

const MIN_WIDTH = 360
const FORM_MIN = 480 // room always left for the form
const WIDE = '(min-width: 1025px)'
const STORE = 'sat-preview-width'
const clamp = (w: number) => Math.round(Math.max(MIN_WIDTH, Math.min(w, window.innerWidth - FORM_MIN)))
const OPENED = 'sat-preview-opened'

const btn = 'btn btn--style-secondary btn--size-small'
const flat = { margin: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' } as const

/** Each button shows the page beside the form; the panel's icon opens it in a new tab instead. */
export function PreviewButtons({ links }: { links: PreviewLink[] }) {
  const [open, setOpen] = useState<PreviewLink | null>(null)
  const { lastUpdateTime } = useDocumentInfo()
  const id = useId()
  const [width, setWidth] = useState(MIN_WIDTH)
  const [wide, setWide] = useState(true)
  const [dragging, setDragging] = useState(false)

  const resize = (next: number) => {
    const w = clamp(next)
    setWidth(w)
    try { localStorage.setItem(STORE, String(w)) } catch {}
  }

  // Only one panel at a time: a form can hold several sets of buttons.
  useEffect(() => {
    const close = (e: Event) => { if ((e as CustomEvent).detail !== id) setOpen(null) }
    window.addEventListener(OPENED, close)
    return () => window.removeEventListener(OPENED, close)
  }, [id])

  const isOpen = Boolean(open)

  // Start from the last chosen width, and stay within limits when the window changes size.
  useEffect(() => {
    if (!isOpen) return
    let saved = 0
    try { saved = Number(localStorage.getItem(STORE)) } catch {}
    const fit = (w: number) => { setWide(window.matchMedia(WIDE).matches); setWidth(clamp(w)) }
    fit(saved || window.innerWidth * 0.45)
    const onResize = () => { setWide(window.matchMedia(WIDE).matches); setWidth((w) => clamp(w)) }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [isOpen])

  // Narrow the admin screen so the form sits next to the panel instead of underneath it.
  useEffect(() => {
    if (!isOpen || !wide) return
    document.body.style.paddingRight = `${width}px`
    return () => { document.body.style.paddingRight = '' }
  }, [isOpen, wide, width])

  const show = (link: PreviewLink) => {
    window.dispatchEvent(new CustomEvent(OPENED, { detail: id }))
    setOpen(link)
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
      {links.map((l) => (
        <button key={l.label} type="button" className={btn} style={flat} aria-pressed={open?.label === l.label} onClick={() => show(l)}>Preview {l.label}</button>
      ))}
      {open && createPortal(
        <aside
          aria-label={`Preview of ${open.label}`}
          style={{ position: 'fixed', top: 0, right: 0, bottom: 0, width: wide ? width : '100vw', userSelect: dragging ? 'none' : undefined, zIndex: 100, display: 'flex', flexDirection: 'column', background: 'var(--theme-bg)', color: 'var(--theme-text)', borderLeft: '1px solid var(--theme-elevation-150)' }}
        >
          {wide && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize preview"
              aria-valuenow={width}
              aria-valuemin={MIN_WIDTH}
              tabIndex={0}
              title="Drag to resize"
              onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); setDragging(true) }}
              onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) resize(window.innerWidth - e.clientX) }}
              onLostPointerCapture={() => setDragging(false)}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
                e.preventDefault()
                resize(width + (e.key === 'ArrowLeft' ? 40 : -40))
              }}
              style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: 10, cursor: 'col-resize', touchAction: 'none', zIndex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: dragging ? 'var(--theme-elevation-150)' : 'var(--theme-elevation-50)' }}
            >
              <span style={{ width: 2, height: 32, background: 'var(--theme-elevation-400)' }} />
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem 0.5rem 1.25rem' }}>
            <strong style={{ marginRight: 'auto' }}>Preview: {open.label}</strong>
            <a href={open.href} target="_blank" rel="noopener noreferrer" className={btn} style={flat} title="Open in a new tab" aria-label="Open in a new tab">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />
              </svg>
            </a>
            <button type="button" className={btn} style={flat} onClick={() => setOpen(null)}>Close</button>
          </div>
          {/* The key reloads the page after each save. */}
          <iframe key={`${open.href}:${lastUpdateTime}`} src={open.href} title={`Preview of ${open.label}`} style={{ flex: 1, width: wide ? 'calc(100% - 10px)' : '100%', marginLeft: wide ? 10 : 0, border: 0, pointerEvents: dragging ? 'none' : undefined }} />
        </aside>,
        document.body,
      )}
    </div>
  )
}
