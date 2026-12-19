import type { Payload } from 'payload'
import { atomic, lockRows } from '../inventory'
import { notify } from '../notify/core'
import { payloadNotify } from '../notify/payloadStore'
import { alertSuperAdmins } from '../rbac/alerts'
import type { ErrorEventData, ErrorSink } from './capture'

/**
 * OBS-01 durable store (source of truth). One row per fingerprint with counters and a bounded sample of recent
 * occurrences. Repeats only update counters, so a flood of identical errors cannot grow the table.
 */
const SLUG = 'error-events' as any
export const RECENT_MAX = 20
export const RESEND_GAP_MS = 5 * 60_000 // an existing problem is re-sent to the sheet at most this often ("storm mode")
export const ALERT_GAP_MS = 60 * 60_000 // a critical problem alerts at most once per hour
const RANK: Record<string, number> = { info: 0, warning: 1, error: 2, critical: 3 }

// SQLite (development) has one connection: a transaction there would swallow or be swallowed by the caller's. Postgres uses its own.
const run = async <T>(payload: Payload, fn: (req: any) => Promise<T>): Promise<T> => ((payload as any).db?.pool ? atomic(payload, fn) : fn(undefined))
// Shared state lives on globalThis: the dev bundler can load this file once per bundle (instrumentation, server, ssr). Module-level
// variables would then be separate copies, and the cron route or the Errors test button would flush an empty backlog.
const g = globalThis as typeof globalThis & { __obsStore?: { chain: Promise<unknown>; backlog: ErrorEventData[] } }
const shared = (g.__obsStore ??= { chain: Promise.resolve(), backlog: [] })
const serial = <T>(fn: () => Promise<T>): Promise<T> => { const r = shared.chain.then(fn, fn); shared.chain = r.catch(() => undefined); return r }

// SQLite (development/tests) has ONE connection shared with the request that failed: writing now could collide with that
// request's open transaction. So on SQLite events wait in memory and are stored at a safe point (the scheduler step or
// flushErrorBacklog). PostgreSQL (production) writes at once on its own connection, so a rolled-back request still leaves its record.
const backlog = shared.backlog
const BACKLOG_MAX = 500
export async function flushErrorBacklog(payload: Payload): Promise<number> {
  let n = 0
  const sink = writer(payload)
  while (backlog.length) { const e = backlog.shift()!; try { await sink(e); n++ } catch { backlog.unshift(e); break } }
  return n
}

export function payloadErrorSink(payload: Payload): ErrorSink {
  const w = writer(payload)
  return { write: async (e) => { if ((payload as any).db?.pool) return w(e); backlog.push(e); if (backlog.length > BACKLOG_MAX) backlog.shift() } }
}

function writer(payload: Payload): (e: ErrorEventData) => Promise<void> {
  return (e) => serial(async () => {
      let alert = false
      await run(payload, async (req) => {
        const find = async () => (await payload.find({ collection: SLUG, req, depth: 0, limit: 1, pagination: false, overrideAccess: true, where: { fingerprint: { equals: e.fingerprint } } as any })).docs[0] as any
        let row = await find()
        if (!row) {
          try {
            await payload.create({ collection: SLUG, req, depth: 0, overrideAccess: true, data: {
              fingerprint: e.fingerprint, category: e.category, severity: e.severity, module: e.module, operation: e.operation, environment: e.environment, message: e.message, stack: e.stack, entityRef: e.entityRef,
              firstSeenAt: e.at, lastSeenAt: e.at, occurrences: 1, lastEventId: e.id, lastCorrelationId: e.correlationId, recent: [{ at: e.at, id: e.id }], status: 'open',
              sheetState: e.severity === 'info' ? 'skipped' : 'pending', sheetAttempts: 0, sheetNextAttemptAt: e.at, alertedAt: e.severity === 'critical' ? e.at : undefined,
            } as any })
            alert = e.severity === 'critical'
            return
          } catch (err) { row = await find(); if (!row) throw err } // created in parallel by another instance: count it instead
        }
        await lockRows(payload, req, 'error_events', [row.id])
        row = await find()
        const recent = [...(Array.isArray(row.recent) ? row.recent : []), { at: e.at, id: e.id }].slice(-RECENT_MAX)
        const severity = RANK[e.severity] > RANK[row.severity] ? e.severity : row.severity
        const sentAt = row.sheetLastSentAt ? new Date(row.sheetLastSentAt).getTime() : 0
        const resend = row.sheetState === 'sent' || row.sheetState === 'pending' || row.sheetState === 'skipped'
        const patch: Record<string, unknown> = {
          occurrences: Number(row.occurrences ?? 1) + 1, lastSeenAt: e.at, lastEventId: e.id, lastCorrelationId: e.correlationId, recent, severity,
          // a resolved problem that happens again is open again (regression)
          ...(row.status === 'resolved' ? { status: 'open', resolvedAt: null } : {}),
        }
        if (severity !== 'info' && resend) {
          patch.sheetState = 'pending'
          patch.sheetNextAttemptAt = new Date(Math.max(Date.parse(e.at), sentAt + RESEND_GAP_MS)).toISOString()
        }
        const lastAlert = row.alertedAt ? new Date(row.alertedAt).getTime() : 0
        if (severity === 'critical' && Date.parse(e.at) - lastAlert >= ALERT_GAP_MS) { patch.alertedAt = e.at; alert = true }
        await payload.update({ collection: SLUG, id: row.id, req, depth: 0, overrideAccess: true, data: patch as any })
      })
      if (alert) await raiseAlert(payload, e).catch(() => undefined)
  })
}

/** Independent of Sheets: an in-app notification (always) and an email to Super Admins (best effort). No details, no addresses. */
async function raiseAlert(payload: Payload, e: ErrorEventData) {
  await notify(payloadNotify(payload), { type: 'system_error', dedupeKey: `obs:${e.fingerprint}:${e.at.slice(0, 13)}`, meta: { category: e.category } }, undefined, new Date(e.at))
  await alertSuperAdmins(payload, { subject: 'SATSUKI: a critical error was recorded', text: `A critical ${e.category} error was recorded. Open Errors in the admin to see it. Time: ${e.at}.` })
}
export { raiseAlert }
