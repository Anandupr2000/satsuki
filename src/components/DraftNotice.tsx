'use client'

import { useEffect, useState } from 'react'

const MINIMIZE_AFTER_MS = 4000

/** Draft preview warning: shown in full, then shrunk to a thin bar that opens again on hover, focus or tap. */
export function DraftNotice() {
  const [closed, setClosed] = useState(false)
  const [minimized, setMinimized] = useState(false)
  const [hover, setHover] = useState(false)
  const [focus, setFocus] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setMinimized(true), MINIMIZE_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])

  if (closed) return null
  const small = minimized && !hover && !focus

  return (
    <div
      role="status"
      tabIndex={0}
      aria-label="Draft preview notice"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocus(false) }}
      // The padding under the minimized bar gives the pointer something easier to reach than a 5px line.
      style={{ position: 'fixed', top: 0, left: 0, right: 0, zIndex: 1000, paddingBottom: small ? 7 : 0 }}
    >
      {/* The row animates between 0 and its natural height, so text that wraps on a phone is never cut off. */}
      <div style={{ display: 'grid', gridTemplateRows: small ? '0fr' : '1fr', minHeight: 5, transition: 'grid-template-rows .25s, background-color .25s', background: small ? '#fccd44' : '#ffe9a8', color: '#3f2a1c', boxShadow: small ? 'none' : '0 1px 4px rgb(63 42 28 / .15)' }}>
        <div style={{ minHeight: 0, overflow: 'hidden', visibility: small ? 'hidden' : 'visible' }}>
          {/* The empty first column matches the close button, so the text stays centred. */}
          <div style={{ display: 'grid', gridTemplateColumns: '32px 1fr 32px', alignItems: 'center', gap: 8, padding: '10px 12px' }}>
            <p style={{ gridColumn: 2, margin: 0, textAlign: 'center', fontSize: 13, lineHeight: 1.45 }}>Draft preview - Links you follow may show the published page.</p>
            <button type="button" onClick={() => setClosed(true)} aria-label="Close draft preview notice" title="Close" style={{ display: 'grid', placeItems: 'center', width: 32, height: 32, padding: 0, border: 0, borderRadius: 4, background: 'none', color: 'inherit', cursor: 'pointer' }}>
              <svg width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" /></svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
