'use client'

import { useEffect, useState } from 'react'

export type MediaFile = { url: string }

/** The file behind an upload field's current value (an id, or the media document itself), saved or not. */
export function useMedia(value: unknown): MediaFile | null {
  const doc = value && typeof value === 'object' ? (value as any) : null
  const id = doc ? null : (value as string | number | null | undefined)
  const [loaded, setLoaded] = useState<{ id: unknown; url: string } | null>(null)

  useEffect(() => {
    if (!id) return
    let stale = false
    fetch(`/api/media/${id}?depth=0`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => { if (!stale && m?.url) setLoaded({ id, url: m.url }) })
      .catch(() => {})
    return () => { stale = true }
  }, [id])

  if (doc?.url) return { url: doc.url }
  return id && loaded && loaded.id === id ? { url: loaded.url } : null
}
