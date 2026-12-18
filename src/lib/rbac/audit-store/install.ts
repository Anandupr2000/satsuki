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
// B05: the same rule for the published role configuration history.
export const ROLE_HISTORY_TRIGGER_SQL = ['UPDATE', 'DELETE'].map((op) =>
  `CREATE TRIGGER IF NOT EXISTS role_config_versions_no_${op.toLowerCase()} BEFORE ${op} ON role_config_versions BEGIN SELECT RAISE(ABORT, 'role history is append-only'); END`)

/**
 * Database-level append-only rule (SQLite). Idempotent. Returns 'installed' / 'no-table' (migration not run yet: audited
 * actions then refuse to run, which is the safe outcome) / 'unavailable' (not a libsql client).
 */
export async function ensureAppendOnlyTriggers(payload: Payload): Promise<'installed' | 'no-table' | 'unavailable'> {
  const pool: any = (payload.db as any)?.pool
  if (pool && typeof pool.query === 'function') return ensurePostgresTriggers(pool) // B04C
  const client: any = (payload.db as any)?.client
  if (!client || typeof client.execute !== 'function') return 'unavailable'
  const t = await client.execute(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'audit_log'`)
  if (!t.rows?.length) return 'no-table'
  for (const sql of TRIGGER_SQL) await client.execute(sql)
  const h = await client.execute(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'role_config_versions'`)
  if (h.rows?.length) for (const sql of ROLE_HISTORY_TRIGGER_SQL) await client.execute(sql)
  return 'installed'
}

/** PostgreSQL version of the same rule: one function, a BEFORE UPDATE/DELETE trigger per protected table. Idempotent. */
async function ensurePostgresTriggers(pool: any): Promise<'installed' | 'no-table'> {
  const exists = async (t: string) => (await pool.query(`SELECT 1 FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = $1`, [t])).rowCount > 0
  if (!(await exists('audit_log'))) return 'no-table'
  // Least-privilege deployments install the triggers with the owner role (docs/b04c/db-roles.sql); then there is nothing to do.
  const want = ['audit_log_no_update', 'audit_log_no_delete', ...((await exists('role_config_versions')) ? ['role_config_versions_no_update', 'role_config_versions_no_delete'] : [])]
  const have = (await pool.query(`SELECT tgname FROM pg_trigger WHERE tgname = ANY($1::text[]) AND NOT tgisinternal`, [want])).rows.length
  if (have === want.length) return 'installed'
  await pool.query(`CREATE OR REPLACE FUNCTION satsuki_append_only() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION '% is append-only', TG_ARGV[0]; END $$ LANGUAGE plpgsql`)
  const protect = async (table: string, label: string) => {
    for (const op of ['update', 'delete']) {
      await pool.query(`DROP TRIGGER IF EXISTS ${table}_no_${op} ON ${table}`)
      await pool.query(`CREATE TRIGGER ${table}_no_${op} BEFORE ${op.toUpperCase()} ON ${table} FOR EACH ROW EXECUTE FUNCTION satsuki_append_only('${label}')`)
    }
  }
  await protect('audit_log', 'audit log')
  if (await exists('role_config_versions')) await protect('role_config_versions', 'role history')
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
