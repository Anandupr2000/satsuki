/**
 * B04B — boot wiring: installs the durable sink (so the B03 staff services stop failing closed), makes the database refuse
 * UPDATE/DELETE on the audit table, and sends the essential security-alert emails.
 */
import type { Payload } from 'payload'
import { installAuditSink, type AuditEvent } from '../audit'
import { alertSuperAdmins } from '../alerts'
import { afterOperation } from '../tx'
import { alertText, ALERT_SUBJECT, shouldEmail } from './policy'
import { AUDIT_COLLECTION, createAuditStoreSink, type AuditStoreOptions } from './sink'

export const TRIGGER_SQL = [
  `CREATE TRIGGER IF NOT EXISTS audit_log_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END`,
  `CREATE TRIGGER IF NOT EXISTS audit_log_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END`,
] as const

/**
 * Database-level append-only rule (SQLite). Idempotent. Returns 'installed' / 'no-table' (migration not run yet: audited
 * actions then refuse to run, which is the safe outcome) / 'unavailable' (not a libsql client).
 */
export async function ensureAppendOnlyTriggers(payload: Payload): Promise<'installed' | 'no-table' | 'unavailable'> {
  const client: any = (payload.db as any)?.client
  if (!client || typeof client.execute !== 'function') return 'unavailable'
  const t = await client.execute(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'audit_log'`)
  if (!t.rows?.length) return 'no-table'
  for (const sql of TRIGGER_SQL) await client.execute(sql)
  return 'installed'
}

const lastMail = new Map<string, number>()
export const ALERT_MAIL_INTERVAL_MS = 10 * 60_000
/** Emails the other Super Admins once per action per 10 minutes. No detail in the message (policy.alertText). */
export function notifySecurityEvent(payload: Payload, event: AuditEvent, deliver?: Parameters<typeof alertSuperAdmins>[1]['deliver']): void {
  if (!shouldEmail(event)) return
  const now = Date.now(); const prev = lastMail.get(event.action)
  if (prev !== undefined && now - prev < ALERT_MAIL_INTERVAL_MS) return
  lastMail.set(event.action, now)
  afterOperation(async () => {
    // The row may have been rolled back with its transaction: only alert about events that really exist.
    const stored = await (payload as any).count({ collection: AUDIT_COLLECTION, overrideAccess: true, where: { eventId: { equals: event.id } } })
    if (!stored.totalDocs) return
    await alertSuperAdmins(payload, { subject: ALERT_SUBJECT, text: alertText(event.category), deliver })
  })
}
export const resetAlertMailThrottle = () => lastMail.clear()

export async function installAuditStore(payload: Payload, opts: Partial<AuditStoreOptions> & { deliver?: Parameters<typeof alertSuperAdmins>[1]['deliver'] } = {}) {
  installAuditSink(createAuditStoreSink({
    getPayload: () => payload,
    beforeWrite: opts.beforeWrite,
    onStored: opts.onStored ?? ((event, p) => notifySecurityEvent(p, event, opts.deliver)),
  }))
  try { return await ensureAppendOnlyTriggers(payload) } catch { return 'unavailable' as const }
}
