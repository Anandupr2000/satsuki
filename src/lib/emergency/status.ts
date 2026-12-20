import type { Payload } from 'payload'

/**
 * Status of the emergency-file housekeeping, kept in the database (the "Emergency files" group of the
 * observability-settings global, read-only, Super Administrator only) so it is visible in the admin panel and shared by every
 * app instance. Best effort both ways: when the database is unreachable, writing is skipped and reading returns null, and the
 * caller falls back to the marker object in the cloud bucket. Never throws.
 */
export type EmergencyStatus = {
  lastPruneAt?: string | null; lastPruneRemoved?: number | null
  lastArchiveAt?: string | null; lastArchiveKey?: string | null
  lastConsolidationCheckAt?: string | null; lastConsolidationMerged?: number | null; consolidationMarkerSaved?: boolean | null
  lastEmergencyError?: string | null
}

const SLUG = 'observability-settings' as any

export async function recordEmergencyStatus(payload: Payload, patch: EmergencyStatus): Promise<boolean> {
  try {
    await payload.updateGlobal({ slug: SLUG, data: { emergency: patch } as any, overrideAccess: true, context: { obsInternal: true } })
    return true
  } catch { return false }
}

export async function readEmergencyStatus(payload: Payload): Promise<EmergencyStatus | null> {
  try {
    const doc: any = await payload.findGlobal({ slug: SLUG, depth: 0, overrideAccess: true })
    return (doc?.emergency as EmergencyStatus) ?? null
  } catch { return null }
}
