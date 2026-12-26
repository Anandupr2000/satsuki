import { readJson, writeJson } from './store'
import { isPreview } from '../preview'

/**
 * Read-only storefront fallback. `snap(key, load)` runs the normal database read and remembers the answer on local disk; if the
 * read later fails (database down, Neon waking up), the last good answer is returned instead, so browsing keeps working.
 * Checkout, accounts and the admin still need the database and fail as before.
 *
 * Only for public, published data (catalogue, collections, site settings). Never wrap anything personal or per-customer.
 */
const WRITE_EVERY_MS = 60_000
/** A saved copy older than this is never served, and is deleted by the scheduler. Default 7 days (EMERGENCY_SNAPSHOT_MAX_DAYS). */
export const maxAgeMs = () => (Number(process.env.EMERGENCY_SNAPSHOT_MAX_DAYS) > 0 ? Number(process.env.EMERGENCY_SNAPSHOT_MAX_DAYS) : 7) * 86_400_000
const g = globalThis as typeof globalThis & { __snapWrites?: Map<string, number>; __snapServed?: { at: string; key: string } | null }
const lastWrite = (g.__snapWrites ??= new Map<string, number>())
g.__snapServed ??= null

/** The most recent time a page was served from a snapshot in this process (for diagnostics), or null. */
export const lastServedFromSnapshot = () => g.__snapServed ?? null

export const keyOf = (k: string) => 'snap-' + k.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 100)

export async function snap<T>(key: string, load: () => Promise<T>): Promise<T> {
  if (await isPreview()) return load() // drafts must never reach the public fallback copy
  const name = keyOf(key)
  try {
    const value = await load()
    const now = Date.now()
    if (value !== undefined && value !== null && now - (lastWrite.get(name) ?? 0) > WRITE_EVERY_MS) {
      lastWrite.set(name, now)
      writeJson(name, { savedAt: new Date(now).toISOString(), value })
    }
    return value
  } catch (error) {
    const saved = readJson<{ savedAt: string; value: T }>(name)
    if (!saved || !(Date.now() - Date.parse(saved.savedAt) <= maxAgeMs())) throw error // none saved, or too old to trust
    g.__snapServed = { at: new Date().toISOString(), key }
    return saved.value
  }
}
