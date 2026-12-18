import { randomUUID } from 'node:crypto'
import type { Payload } from 'payload'
import { notify } from '../notify/core'
import { payloadNotify } from '../notify/payloadStore'
import { alertSuperAdmins } from '../rbac/alerts'
import { decryptSecret } from '../crypto'
import { parseServiceAccount, SheetsClient, SheetsError, TAB_FOR, toRow, type SheetsConfig, type Tab } from './sheets'

/**
 * OBS-01 delivery worker: copies error rows to the Google Sheet. Runs as one step of the existing 1-minute scheduler call.
 *  - claim: atomic and leased (Postgres: FOR UPDATE SKIP LOCKED), so two instances never send the same row;
 *  - batching: one append call per tab and one update call per run (stays far below the Sheets write quota);
 *  - retry: backoff 1, 2, 5, 15, 60 minutes, then every hour, up to MAX_ATTEMPTS, then `dead` (dead letter, re-queue by a Super Admin);
 *  - duplicates: after an unclear failure the sheet is searched for our fingerprint before appending again;
 *  - never touches the app's business data and never throws into the scheduler.
 * Latency target: a new error reaches the sheet within about 3 minutes while the scheduler runs every minute.
 */
const SLUG = 'error-events' as any
export const MAX_ATTEMPTS = 8
export const BACKOFF_MIN = [1, 2, 5, 15, 60, 60, 60, 60]
export const LEASE_MS = 5 * 60_000
export const BATCH = 50
export const STALL_ALERT_MS = 30 * 60_000
export const DELIVERY_ALERT_GAP_MS = 60 * 60_000

export type RunResult = { skipped?: 'disabled' | 'not-configured' | 'locked'; claimed: number; sent: number; failed: number; dead: number; error?: string }
type Opts = { now?: Date; sheets?: Partial<Pick<SheetsConfig, 'fetchImpl' | 'apiBase' | 'tokenUrl'>> }

async function claim(payload: Payload, now: Date, token: string): Promise<any[]> {
  const iso = now.toISOString(), until = new Date(now.getTime() + LEASE_MS).toISOString()
  const pool = (payload as any).db?.pool
  if (pool) {
    const r = await pool.query(
      `WITH due AS (
         SELECT id FROM error_events
         WHERE (sheet_state = 'pending' AND (sheet_next_attempt_at IS NULL OR sheet_next_attempt_at <= $3)) OR (sheet_state = 'processing' AND sheet_locked_until < $3)
         ORDER BY sheet_next_attempt_at LIMIT $4 FOR UPDATE SKIP LOCKED)
       UPDATE error_events e SET sheet_state = 'processing', sheet_lock_token = $1, sheet_locked_until = $2, sheet_attempts = COALESCE(e.sheet_attempts, 0) + 1
       FROM due WHERE e.id = due.id RETURNING e.id`, [token, until, iso, BATCH])
    const ids = r.rows.map((x: any) => x.id)
    if (!ids.length) return []
    return (await payload.find({ collection: SLUG, depth: 0, pagination: false, limit: ids.length, overrideAccess: true, where: { id: { in: ids } } as any })).docs
  }
  const due = await payload.find({ collection: SLUG, depth: 0, limit: BATCH, pagination: false, sort: 'sheetNextAttemptAt', overrideAccess: true, where: { or: [
    { and: [{ sheetState: { equals: 'pending' } }, { or: [{ sheetNextAttemptAt: { less_than_equal: iso } }, { sheetNextAttemptAt: { exists: false } }] }] },
    { and: [{ sheetState: { equals: 'processing' } }, { sheetLockedUntil: { less_than: iso } }] },
  ] } as any })
  const out: any[] = []
  for (const d of due.docs as any[]) {
    await payload.update({ collection: SLUG, id: d.id, depth: 0, overrideAccess: true, data: { sheetState: 'processing', sheetLockToken: token, sheetLockedUntil: until, sheetAttempts: (d.sheetAttempts ?? 0) + 1 } as any })
    out.push({ ...d, sheetState: 'processing', sheetLockToken: token, sheetAttempts: (d.sheetAttempts ?? 0) + 1 })
  }
  return out
}

const setStatus = (payload: Payload, patch: Record<string, unknown>) =>
  payload.updateGlobal({ slug: 'observability-settings' as any, data: patch as any, overrideAccess: true, context: { obsInternal: true } }).catch(() => undefined)

export async function runSheetsDelivery(payload: Payload, opts: Opts = {}): Promise<RunResult> {
  const now = opts.now ?? new Date()
  const result: RunResult = { claimed: 0, sent: 0, failed: 0, dead: 0 }
  try {
    const s: any = await payload.findGlobal({ slug: 'observability-settings' as any, depth: 0, overrideAccess: true, context: { readSecrets: true } })
    if (!s?.enabled) return { ...result, skipped: 'disabled' }
    const account = s.serviceAccountKey && s.spreadsheetId ? (() => { try { return parseServiceAccount(decryptSecret(s.serviceAccountKey)) } catch { return null } })() : null
    if (!account) return { ...result, skipped: 'not-configured' }

    await watchdog(payload, s, now)
    const token = randomUUID()
    const rows = await claim(payload, now, token)
    result.claimed = rows.length
    await setStatus(payload, { lastAttemptAt: now.toISOString() })
    if (!rows.length) return result

    const client = new SheetsClient({ spreadsheetId: s.spreadsheetId, account, ...(opts.sheets ?? {}) })
    const settle = async (d: any, patch: Record<string, unknown>) => {
      const cur: any = await payload.findByID({ collection: SLUG, id: d.id, depth: 0, overrideAccess: true }).catch(() => null)
      if (!cur || cur.sheetLockToken !== token) return // the lease was lost: another worker owns it now
      await payload.update({ collection: SLUG, id: d.id, depth: 0, overrideAccess: true, data: { sheetLockToken: null, sheetLockedUntil: null, ...patch } as any })
    }
    const failAll = async (list: any[], err: SheetsError | Error) => {
      const kind = err instanceof SheetsError ? err.kind : 'transient'
      for (const d of list) {
        const attempts = Number(d.sheetAttempts ?? 1)
        // a configuration problem (bad key / not shared / wrong link) will not fix itself in minutes: wait longer, never skip rows
        const dead = attempts >= MAX_ATTEMPTS
        const wait = (BACKOFF_MIN[Math.min(attempts - 1, BACKOFF_MIN.length - 1)] ?? 60) * (kind === 'auth' || kind === 'permanent' ? 4 : 1)
        await settle(d, dead ? { sheetState: 'dead', sheetLastError: err.message.slice(0, 200) } : { sheetState: 'pending', sheetNextAttemptAt: new Date(now.getTime() + wait * 60_000).toISOString(), sheetLastError: err.message.slice(0, 200) })
        dead ? result.dead++ : result.failed++
      }
      const prev: any = await payload.findGlobal({ slug: 'observability-settings' as any, depth: 0, overrideAccess: true })
      await setStatus(payload, { lastDeliveryError: err.message.slice(0, 200), failuresSinceOk: Number(prev?.failuresSinceOk ?? 0) + list.length, firstFailureAt: prev?.firstFailureAt || now.toISOString() })
    }

    const done = new Set<unknown>()
    try {
      await client.ensureTabs()
      // 1) append what has never been written, one call per tab
      const appends = new Map<Tab, { d: any; overview: boolean }[]>()
      const updates: { d: any; row: number }[] = []
      for (const d of rows) {
        const tab = TAB_FOR[d.category] ?? 'SYSTEM_ERRORS'
        const retrying = Number(d.sheetAttempts ?? 1) > 1
        if (d.categoryRow == null && retrying) { const f = await client.findRow(tab, d.fingerprint); if (f) d.categoryRow = f }
        if (d.overviewRow == null && retrying) { const f = await client.findRow('ERROR_OVERVIEW', d.fingerprint); if (f) d.overviewRow = f }
        if (d.categoryRow == null) (appends.get(tab) ?? appends.set(tab, []).get(tab)!).push({ d, overview: false })
        if (d.overviewRow == null) (appends.get('ERROR_OVERVIEW') ?? appends.set('ERROR_OVERVIEW', []).get('ERROR_OVERVIEW')!).push({ d, overview: true })
        else updates.push({ d, row: d.overviewRow })
      }
      for (const [tab, list] of appends) {
        const first = await client.append(tab, list.map((x) => toRow(x.d)))
        list.forEach((x, i) => { if (x.overview) x.d.overviewRow = first + i; else x.d.categoryRow = first + i })
      }
      // 2) refresh existing overview rows (count, last seen, status) in one call
      await client.update('ERROR_OVERVIEW', updates.map((u) => ({ row: u.row, values: toRow(u.d) })))
      for (const d of rows) {
        done.add(d.id)
        await settle(d, { sheetState: 'sent', sheetAttempts: 0, sheetLastError: null, sheetLastSentAt: now.toISOString(), overviewRow: d.overviewRow, categoryRow: d.categoryRow, statusSynced: d.status })
        result.sent++
      }
      const prev: any = await payload.findGlobal({ slug: 'observability-settings' as any, depth: 0, overrideAccess: true })
      if (Number(prev?.failuresSinceOk ?? 0) > 0) {
        // report the earlier outage in the sheet itself, once
        await client.append('SHEETS_DELIVERY_ERRORS', [[now.toISOString(), String(prev.failuresSinceOk), prev.firstFailureAt ?? '', prev.lastDeliveryError ?? '']]).catch(() => undefined)
      }
      await setStatus(payload, { lastDeliveryAt: now.toISOString(), lastDeliveryError: null, failuresSinceOk: 0, firstFailureAt: null })
    } catch (e: any) {
      await failAll(rows.filter((d) => !done.has(d.id)), e instanceof Error ? e : new Error('delivery failed'))
      result.error = String(e?.message ?? 'delivery failed').slice(0, 200)
    }
    return result
  } catch (e: any) {
    return { ...result, error: String(e?.message ?? 'worker failed').slice(0, 200) }
  }
}

/** Independent alert: rows stuck for 30 minutes or dead-lettered. Separate from the Sheet (it could be the thing that is down). */
async function watchdog(payload: Payload, s: any, now: Date) {
  try {
    const cutoff = new Date(now.getTime() - STALL_ALERT_MS).toISOString()
    const [stuck, dead] = await Promise.all([
      payload.count({ collection: SLUG, overrideAccess: true, where: { and: [{ sheetState: { in: ['pending', 'processing'] } }, { sheetNextAttemptAt: { less_than: cutoff } }, { sheetAttempts: { greater_than: 0 } }] } as any }),
      payload.count({ collection: SLUG, overrideAccess: true, where: { sheetState: { equals: 'dead' } } as any }),
    ])
    if (!stuck.totalDocs && !dead.totalDocs) return
    const last = s.lastAlertAt ? new Date(s.lastAlertAt).getTime() : 0
    if (now.getTime() - last < DELIVERY_ALERT_GAP_MS) return
    await setStatus(payload, { lastAlertAt: now.toISOString() })
    await notify(payloadNotify(payload), { type: 'system_error', dedupeKey: `obs-delivery:${now.toISOString().slice(0, 13)}`, meta: { category: 'sheets' } }, undefined, now)
    await alertSuperAdmins(payload, { subject: 'SATSUKI: error reports are not reaching the Google Sheet', text: 'Delivery of error reports to the Google Sheet is stuck or failing. Errors are still stored safely in the admin (Errors). Check Error reporting settings and that the sheet is shared with the service account.' })
  } catch { /* an alert problem never blocks delivery */ }
}

/** A Super Admin re-queues rows that were given up on (after fixing the cause). */
export async function requeueDead(payload: Payload): Promise<number> {
  const r = await payload.update({ collection: SLUG, overrideAccess: true, depth: 0, where: { sheetState: { equals: 'dead' } } as any, data: { sheetState: 'pending', sheetAttempts: 0, sheetNextAttemptAt: new Date().toISOString(), sheetLastError: null } as any })
  return (r as any).docs?.length ?? 0
}

export const RETAIN_RESOLVED_DAYS = 90
export const RETAIN_OTHER_DAYS = 180
/** Retention: resolved problems 90 days, everything else 180 days after it was last seen. */
export async function purgeOldErrors(payload: Payload, now = new Date()): Promise<number> {
  const day = 86_400_000
  const a = await payload.delete({ collection: SLUG, overrideAccess: true, where: { and: [{ status: { equals: 'resolved' } }, { lastSeenAt: { less_than: new Date(now.getTime() - RETAIN_RESOLVED_DAYS * day).toISOString() } }] } as any })
  const b = await payload.delete({ collection: SLUG, overrideAccess: true, where: { lastSeenAt: { less_than: new Date(now.getTime() - RETAIN_OTHER_DAYS * day).toISOString() } } as any })
  return ((a as any).docs?.length ?? 0) + ((b as any).docs?.length ?? 0)
}
