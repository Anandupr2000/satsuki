import type { Payload } from 'payload'
import { captureError } from '@/lib/obs/capture'
import { appendLine, readLines, remove } from '@/lib/emergency/store'
import { clearEmergencyAlertMark, rememberRecipients, sendEmergencyAlert } from '@/lib/emergency/alert'

/**
 * Database health probe, run by the scheduler (every minute) so a Neon outage, a slow wake-up from scale-to-zero or a
 * credentials problem is recorded in the Errors collection (and the Google Sheet) even when nobody is visiting the site.
 * It also keeps a Neon compute from idling into suspension.
 *
 * While the database is down nothing can be written to it, so a failed probe goes to a local outage log (and, from the second
 * failed probe in a row, to an emergency email that does not need the database). When the database answers again the log is
 * turned into ONE critical error (stored, sheet, Super Admin alert) and deleted. Slow probes go through captureError as warnings.
 * Identical problems share one fingerprint, so repeats are one row with a growing counter. Never throws.
 */
const OUTAGE_LOG = 'outage.jsonl'
const ALERT_AFTER_FAILURES = 2 // two failed probes in a row (about two minutes) before the emergency email
export type DbHealth = { ok: boolean; ms: number; slow: boolean; retried: boolean; at: string }

const SLOW_MS = Number(process.env.DB_HEALTH_SLOW_MS) || 1500     // slower than this is reported as a warning
const TIMEOUT_MS = Number(process.env.DB_HEALTH_TIMEOUT_MS) || 8000 // one attempt gives up after this long
const RETRY_DELAY_MS = 2000                                         // a suspended Neon compute wakes within a few seconds

const g = globalThis as typeof globalThis & { __dbHealth?: { last: DbHealth | null; failures: number } }
const state = (g.__dbHealth ??= { last: null, failures: 0 })

/** Last probe result in this process, or null before the first run. */
export const lastDbHealth = () => state.last
export const dbFailureStreak = () => state.failures

async function ping(payload: Payload) {
  const started = Date.now()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      payload.count({ collection: 'users', overrideAccess: true }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`database did not answer within ${TIMEOUT_MS} ms`)), TIMEOUT_MS) }),
    ])
  } finally { if (timer) clearTimeout(timer) }
  return Date.now() - started
}

export async function checkDatabaseHealth(payload: Payload): Promise<DbHealth> {
  let retried = false
  let ms = 0
  let failure: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    const t0 = Date.now()
    try { ms = await ping(payload); failure = undefined; break } catch (error) {
      ms = Date.now() - t0; failure = error
      if (attempt === 0) { retried = true; await new Promise((r) => setTimeout(r, RETRY_DELAY_MS)) }
    }
  }
  const ok = failure === undefined
  const slow = ok && ms > SLOW_MS
  const result: DbHealth = { ok, ms, slow, retried, at: new Date().toISOString() }
  state.last = result
  state.failures = ok ? 0 : state.failures + 1

  if (!ok) {
    await recordProbeFailure(failure, ms)
  } else {
    await closeOutage()
    if (slow) {
      // The number is normalised in the fingerprint, so repeated slow probes collapse into one row.
      captureError({ category: 'system', severity: 'warning', module: 'dbHealth', operation: 'slow-query', message: `database health probe took ${ms} ms (limit ${SLOW_MS} ms)${retried ? ' after a retry' : ''}`, context: { job: 'db-health' } })
    }
  }
  return result
}

const brief = (e: unknown) => String((e as any)?.message ?? e ?? 'unknown').replace(/\s+/g, ' ').slice(0, 160)

/** Local-only record of a failed probe (also used when the app cannot even start its database client). Never throws. */
export async function recordProbeFailure(error: unknown, ms = 0) {
  try {
    appendLine(OUTAGE_LOG, { at: new Date().toISOString(), ms, error: brief(error) })
    if (readLines(OUTAGE_LOG).length >= ALERT_AFTER_FAILURES) {
      await sendEmergencyAlert('Database is not answering', `The database health check has failed ${ALERT_AFTER_FAILURES} or more times in a row. The storefront is serving its last saved catalogue where it can; checkout, accounts and the admin need the database. Time: ${new Date().toISOString()}. Check the Neon dashboard.`)
    }
  } catch { /* the monitor must never break the scheduler */ }
}

/** The database answers: turn the local outage log (if any) into one stored critical error, then clear it. */
async function closeOutage() {
  try {
    const log = readLines<{ at: string }>(OUTAGE_LOG)
    if (!log.length) return
    captureError({
      category: 'system', severity: 'critical', module: 'dbHealth', operation: 'outage',
      message: `database outage: ${log.length} failed health probes between ${log[0].at} and ${log[log.length - 1].at}`,
      context: { job: 'db-health', probes: log.length },
    })
    remove(OUTAGE_LOG)
    clearEmergencyAlertMark()
  } catch { /* ignore */ }
}

/** Copies the active Super Admin emails to local disk so the emergency email knows who to tell when the database is down. Never throws. */
export async function refreshAlertRecipients(payload: Payload) {
  try {
    const { docs } = await payload.find({
      collection: 'users', depth: 0, limit: 100, pagination: false, overrideAccess: true,
      where: { and: [{ status: { not_equals: 'inactive' } }, { or: [{ role: { equals: 'superAdmin' } }, { role: { equals: 'admin' } }] }] } as any,
    })
    rememberRecipients((docs as any[]).filter((u) => u.onboardingState !== 'pending').map((u) => u.email))
  } catch { /* keep the previous list */ }
}
