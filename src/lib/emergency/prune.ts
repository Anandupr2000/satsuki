import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand } from '@aws-sdk/client-s3'
import type { Payload } from 'payload'
import { bucketFor, currentStorage, s3Client } from '../storageSettings'
import { captureError } from '../obs/capture'
import { keyOf, maxAgeMs } from './snapshot'
import { readEmergencyStatus, recordEmergencyStatus, type EmergencyStatus } from './status'
import { listFiles, readJson, remove } from './store'

/**
 * Housekeeping for the local snapshots, run by the scheduler (at most once every 4 hours):
 *  - a snapshot older than the age limit (7 days, EMERGENCY_SNAPSHOT_MAX_DAYS) is deleted;
 *  - the snapshot of a product that is no longer published is deleted, so a removed piece cannot reappear during an outage.
 *
 * Before deleting, the NEWEST of the snapshots being deleted is uploaded to the cloud object store, if one is configured
 * (Cloudflare R2), to a key stamped with the month: `emergency/latest-deleted-snapshot-YYYY-MM.json`. Within a month each
 * upload replaces the previous one, so the bucket gets one small object per month. With local-disk storage nothing is
 * uploaded. A failed upload never blocks the deletion (it is only reported).
 *
 * Monthly objects older than 6 months are consolidated (checked every 2 months at most; the time of the last merge is read from the consolidated file, so a restart does not reset it): they are merged into one file,
 * `emergency/snapshots-consolidated.json` (newest 12 entries kept), and only after that file is saved are the merged monthly
 * objects deleted. So the bucket holds at most about 7 monthly objects plus the consolidated file and one small marker.
 *
 * When the last merge check ran is kept in two places so the 2-month interval survives restarts: the database (shown read-only
 * in Admin -> Error reporting -> Emergency files, shared by every instance) and `emergency/last-consolidation-check.json` in the
 * bucket (works while the database is down). The newer of the two wins. Status of each clean-up is written to the same admin record.
 */
const PREFIX = 'emergency/latest-deleted-snapshot-'
export const CONSOLIDATED_KEY = 'emergency/snapshots-consolidated.json'
const CONSOLIDATE_AFTER_MONTHS = 6
const CONSOLIDATED_MAX = 12
export const CHECK_MARKER_KEY = 'emergency/last-consolidation-check.json'
const CONSOLIDATE_EVERY_MS = 60 * 24 * 3600_000 // about 2 months
const CONSOLIDATE_RETRY_MS = 24 * 3600_000 // after a failed attempt, try again in a day
export const archiveKey = (d: Date = new Date()) => `${PREFIX}${d.toISOString().slice(0, 7)}.json`

/** Monthly archive keys whose month is more than 6 months before `now` (oldest first). */
export function monthsToConsolidate(keys: string[], now: Date = new Date()): string[] {
  const cur = now.getUTCFullYear() * 12 + now.getUTCMonth()
  return keys.filter((k) => {
    const m = k.startsWith(PREFIX) ? /-(\d{4})-(\d{2})\.json$/.exec(k) : null
    return !!m && Number(m[1]) * 12 + Number(m[2]) - 1 < cur - CONSOLIDATE_AFTER_MONTHS
  }).sort()
}

type Sender = { send: (command: any) => Promise<any> }
const isMissing = (e: any) => e?.name === 'NoSuchKey' || e?.name === 'NotFound' || e?.$metadata?.httpStatusCode === 404
const readObject = async (client: Sender, Bucket: string, Key: string): Promise<any | null> => {
  try { const o = await client.send(new GetObjectCommand({ Bucket, Key })); return JSON.parse(await o.Body.transformToString()) } catch (e) { if (isMissing(e)) return null; throw e }
}

/** Merges monthly objects older than 6 months into the consolidated file, then deletes them. Returns how many were merged. */
export async function consolidateArchive(client: Sender, bucket: string, now: Date = new Date()): Promise<number> {
  const listed = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: PREFIX }))
  const due = monthsToConsolidate(((listed.Contents ?? []) as { Key?: string }[]).map((o) => o.Key ?? ''), now)
  if (!due.length) return 0
  const existing = (await readObject(client, bucket, CONSOLIDATED_KEY))?.entries ?? []
  const added: any[] = []
  for (const Key of due) { const o = await readObject(client, bucket, Key); if (o) added.push({ month: Key.slice(PREFIX.length, -5), ...o }) }
  const entries = [...existing, ...added].sort((a, b) => String(b.savedAt ?? '').localeCompare(String(a.savedAt ?? ''))).slice(0, CONSOLIDATED_MAX)
  await client.send(new PutObjectCommand({ Bucket: bucket, Key: CONSOLIDATED_KEY, ContentType: 'application/json', Body: JSON.stringify({ updatedAt: now.toISOString(), entries }) }))
  for (const Key of due) await client.send(new DeleteObjectCommand({ Bucket: bucket, Key })) // only after the consolidated file is saved
  return due.length
}
const EVERY_MS = 4 * 3600_000
const g = globalThis as typeof globalThis & { __emergencyPruneAt?: number; __emergencyConsolidateAt?: number; __emergencyLastError?: string }
const note = (e: unknown) => { g.__emergencyLastError = String((e as any)?.message ?? e).replace(/\s+/g, ' ').slice(0, 200) }

type Saved = { savedAt?: string; value?: unknown }

export async function pruneEmergencyFiles(payload: Payload, opts: { force?: boolean } = {}): Promise<{ removed: number; archived: boolean }> {
  if (!opts.force && Date.now() - (g.__emergencyPruneAt ?? 0) < EVERY_MS) return { removed: 0, archived: false }
  g.__emergencyPruneAt = Date.now()
  g.__emergencyLastError = undefined
  const consolidation = await consolidateIfDue(payload)
  const result = await runPrune(payload)
  const now = new Date().toISOString()
  // Shown read-only in the admin panel (Error reporting -> Emergency files). Skipped silently if the database does not answer.
  await recordEmergencyStatus(payload, {
    lastPruneAt: now, lastPruneRemoved: result.removed,
    ...(result.archived ? { lastArchiveAt: now, lastArchiveKey: archiveKey() } : {}),
    ...(consolidation ?? {}),
    lastEmergencyError: g.__emergencyLastError ?? null,
  })
  return result
}

async function runPrune(payload: Payload): Promise<{ removed: number; archived: boolean; archiveFile?: string }> {
  try {
    const limit = maxAgeMs()
    const files = listFiles('snap-')
    if (!files.length) return { removed: 0, archived: false }

    // Slugs that are still published. If this read fails we skip the product check and prune by age only.
    let live: Set<string> | null = null
    try {
      const { docs } = await payload.find({ collection: 'products', where: { status: { equals: 'published' } } as any, limit: 5000, pagination: false, depth: 0, overrideAccess: true, select: { slug: true } as any })
      live = new Set((docs as any[]).map((d) => keyOf(`product:${String(d.slug).slice(0, 100)}`)))
    } catch { /* age only */ }

    const doomed: { file: string; saved?: Saved }[] = []
    for (const file of files) {
      const saved = readJson<Saved>(file)
      const age = saved?.savedAt ? Date.now() - Date.parse(saved.savedAt) : Infinity
      const expired = !(age <= limit)
      const unpublished = live !== null && file.startsWith('snap-product-') && !live.has(file)
      if (expired || unpublished) doomed.push({ file, saved })
    }
    if (!doomed.length) return { removed: 0, archived: false }

    const newest = doomed
      .filter((d) => d.saved?.savedAt && !Number.isNaN(Date.parse(d.saved.savedAt)))
      .sort((a, b) => Date.parse(b.saved!.savedAt!) - Date.parse(a.saved!.savedAt!))[0]
    let archived = false
    if (newest) archived = await archive(payload, newest.file, newest.saved!)

    for (const d of doomed) remove(d.file)
    return { removed: doomed.length, archived }
  } catch (error) {
    note(error)
    captureError({ category: 'system', severity: 'warning', module: 'emergency', operation: 'prune', error })
    return { removed: 0, archived: false }
  }
}

async function archive(payload: Payload, file: string, saved: Saved): Promise<boolean> {
  try {
    const c = await currentStorage(payload)
    if (c.provider !== 's3') return false // no cloud provider configured
    await s3Client(c).send(new PutObjectCommand({
      Bucket: bucketFor(c, 'media'), Key: archiveKey(), ContentType: 'application/json',
      Body: JSON.stringify({ file, savedAt: saved.savedAt, archivedAt: new Date().toISOString(), value: saved.value }),
    }))
    return true
  } catch (error) {
    note(error)
    captureError({ category: 'system', severity: 'warning', module: 'emergency', operation: 'archive-snapshot', error })
    return false
  }
}

/** When the last merge check ran, according to the bucket: the newer of the marker object and the consolidated file (ms; 0 if neither exists). */
export async function lastConsolidationCheck(client: Sender, bucket: string): Promise<number> {
  const at = (v: unknown) => { const t = Date.parse(String(v ?? '')); return Number.isNaN(t) ? 0 : t }
  const [marker, consolidated] = await Promise.all([readObject(client, bucket, CHECK_MARKER_KEY), readObject(client, bucket, CONSOLIDATED_KEY)])
  return Math.max(at(marker?.checkedAt), at(consolidated?.updatedAt))
}

async function saveMarker(client: Sender, bucket: string, checkedAt: number, merged: number): Promise<boolean> {
  try {
    await client.send(new PutObjectCommand({ Bucket: bucket, Key: CHECK_MARKER_KEY, ContentType: 'application/json', Body: JSON.stringify({ checkedAt: new Date(checkedAt).toISOString(), merged }) }))
    return true
  } catch (error) { note(error); return false }
}

/** Runs the merge check if the last one was 2+ months ago. Returns the status to record, or null when nothing ran. */
async function consolidateIfDue(payload: Payload): Promise<EmergencyStatus | null> {
  try {
    const c = await currentStorage(payload)
    if (c.provider !== 's3') return null
    const client = s3Client(c)
    const bucket = bucketFor(c, 'media')
    // First run in this process: learn the last check time from the database and the bucket marker (newest wins), so a restart does not trigger a check.
    if (g.__emergencyConsolidateAt === undefined) {
      const fromDb = Date.parse((await readEmergencyStatus(payload))?.lastConsolidationCheckAt ?? '')
      g.__emergencyConsolidateAt = Math.max(Number.isNaN(fromDb) ? 0 : fromDb, await lastConsolidationCheck(client, bucket))
    }
    if (Date.now() - g.__emergencyConsolidateAt < CONSOLIDATE_EVERY_MS) return null
    const checkedAt = Date.now()
    g.__emergencyConsolidateAt = checkedAt
    let merged: number
    try { merged = await consolidateArchive(client, bucket) } catch (error) {
      g.__emergencyConsolidateAt = checkedAt - CONSOLIDATE_EVERY_MS + CONSOLIDATE_RETRY_MS // retry in a day, not in 2 months
      throw error
    }
    const markerSaved = await saveMarker(client, bucket, checkedAt, merged)
    return { lastConsolidationCheckAt: new Date(checkedAt).toISOString(), lastConsolidationMerged: merged, consolidationMarkerSaved: markerSaved }
  } catch (error) {
    note(error)
    captureError({ category: 'system', severity: 'warning', module: 'emergency', operation: 'consolidate-archive', error })
    return null
  }
}
