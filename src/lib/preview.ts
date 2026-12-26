import { cache } from 'react'
import { isStaffUser } from './access'

/** Added to a storefront address to ask for the draft view. `proxy.ts` turns it into PREVIEW_HEADER. */
export const PREVIEW_PARAM = 'preview'
export const PREVIEW_HEADER = 'x-sat-preview'

/**
 * True only when this request asks for a preview AND comes from signed-in staff; anyone else gets the published page.
 * Draft reads must never be cached or written to the fallback snapshots (see cachedRead and snap).
 * Imports are dynamic because scripts and tests load this file outside Next.
 */
export const isPreview = cache(async (): Promise<boolean> => {
  try {
    const { headers } = await import('next/headers.js')
    const h = await headers()
    if (h.get(PREVIEW_HEADER) !== '1') return false
    const { getPayloadClient } = await import('./payload')
    const { user } = await (await getPayloadClient()).auth({ headers: h })
    return isStaffUser(user)
  } catch {
    return false
  }
})

/**
 * Which documents a storefront list includes: published ones, or in a preview every draft too. Collections also leave out
 * archived ones. Products have no "archived" status, and Postgres rejects a value its enum does not have.
 */
export const visible = (preview: boolean, canBeArchived = false): any => {
  if (!preview) return { status: { equals: 'published' } }
  return canBeArchived ? { status: { not_equals: 'archived' } } : {}
}
