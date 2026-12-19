/**
 * B04B — the durable audit sink. Implements the B02 `AuditSink` (append only) on top of the `audit-log` collection.
 *
 * - The row is written inside the CALLER's transaction (`ctx.req.transactionID`) or, with none, inside a new serialised one.
 *   If the write fails this throws AUDIT_WRITE_FAILED, so a mandatory audit rolls its business change back.
 * - Every event is re-validated against the B04A catalogue before storage: unknown actions are refused, the category and
 *   resource type are the catalogue's (B03's `users` becomes `staff`), before/after are cut down to the action's allowlist,
 *   free text is redacted, network detail is kept only for security-relevant actions.
 * - The object exposes `append` only (no update/delete/clear) and passes B04A's `assertAppendOnlySink`.
 */
import { randomUUID } from 'node:crypto'
import { isIP } from 'node:net'
import type { Payload } from 'payload'
import type { AuditEvent, AuditSink } from '../audit'
import { DEFAULT_CATALOG, type AuditCatalog } from '../audit-foundation/catalog'
import { auditInvalid, auditUnavailable, auditWriteFailed } from '../audit-foundation/errors'
import type { AuditIssue } from '../audit-foundation/errors'
import { redactString, sanitizeBySchema } from '../audit-foundation/redact'
import { inTx } from '../tx'
import { runAsAuditWriter } from './guard'
import { eventToRow } from './policy'
import { captureError } from '../../obs/capture'

export const AUDIT_COLLECTION = 'audit-log'
const ID = /^[A-Za-z0-9_-]{8,64}$/
const RESOURCE_ID = /^[A-Za-z0-9_.:-]{1,120}$/
const LEGACY_RESOURCE: Record<string, string> = { users: 'staff' } // B03 names its staff resource "users"
const clean = (s: string, max: number) => s.replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

/** Turns a B02-shaped event into the stored, validated shape, or throws a sanitised AuditError. Pure. */
export function canonicalizeEvent(event: AuditEvent, catalog: AuditCatalog = DEFAULT_CATALOG): AuditEvent {
  const issues: AuditIssue[] = []
  const bad = (code: AuditIssue['code'], path: string) => { issues.push({ code, path }) }
  const entry = event && typeof event.action === 'string' ? catalog.get(event.action) : undefined
  if (!entry) throw auditInvalid([{ code: 'UNKNOWN_ACTION', path: 'action' }])

  if (!['success', 'denied', 'failed'].includes(event.outcome)) bad('INVALID_OUTCOME', 'outcome')
  if (!event.actor || !entry.actors.includes(event.actor.kind)) bad('ACTOR_NOT_ALLOWED', 'actor')
  if (typeof event.id !== 'string' || !ID.test(event.id)) bad('INVALID_INPUT', 'id')
  const at = new Date(event.at)
  if (Number.isNaN(at.getTime())) bad('INVALID_TIME', 'at')

  let resource: AuditEvent['resource']
  if (event.resource) {
    const type = LEGACY_RESOURCE[event.resource.type] ?? event.resource.type
    const id = event.resource.id
    const idOk = id === undefined || (typeof id === 'number' && Number.isFinite(id)) || (typeof id === 'string' && RESOURCE_ID.test(id))
    if (type !== entry.resource.type) bad('RESOURCE_MISMATCH', 'resource.type')
    else if (!idOk) bad('INVALID_RESOURCE_ID', 'resource.id')
    else resource = id === undefined ? { type } : { type, id }
  }
  if (entry.resource.idRequired && event.outcome === 'success' && resource?.id === undefined) bad('RESOURCE_ID_REQUIRED', 'resource.id')

  const rawReason = typeof event.reason === 'string' ? clean(event.reason, 1000) : ''
  if (entry.reasonRequired && event.outcome === 'success' && rawReason.length < 5) bad('REASON_REQUIRED', 'reason')
  if (issues.length) throw auditInvalid(issues)

  const before = sanitizeBySchema(entry.fields, event.before).value
  const after = sanitizeBySchema(entry.fields, event.after).value
  let network: AuditEvent['network']
  if (entry.captureNetwork && event.network) {
    const ip = typeof event.network.ip === 'string' && isIP(event.network.ip.trim()) ? event.network.ip.trim() : undefined
    const ua = typeof event.network.userAgent === 'string' ? clean(event.network.userAgent, 200) : undefined
    if (ip || ua) network = { ...(ip ? { ip } : {}), ...(ua ? { userAgent: ua } : {}) }
  }
  return {
    id: event.id,
    at: at.toISOString(),
    correlationId: typeof event.correlationId === 'string' && ID.test(event.correlationId) ? event.correlationId : randomUUID(),
    category: entry.category, // the catalogue is authoritative (B03 sent `auth` for the emergency sign-in; the catalogue says `security`)
    action: entry.action,
    outcome: event.outcome,
    actor: { id: event.actor.id ?? null, role: event.actor.role ?? null, name: typeof event.actor.name === 'string' ? clean(event.actor.name, 120) || null : null, permissionVersion: event.actor.permissionVersion ?? null, kind: event.actor.kind },
    ...(resource ? { resource } : {}),
    ...(rawReason ? { reason: redactString(rawReason, 500).value } : {}),
    ...(before && Object.keys(before).length ? { before } : {}),
    ...(after && Object.keys(after).length ? { after } : {}),
    ...(network ? { network } : {}),
  }
}

export type AuditStoreOptions = {
  getPayload: () => Payload | null | undefined
  catalog?: AuditCatalog
  /** Test hook: runs inside the transaction just before the row is written (fault injection). */
  beforeWrite?: () => void | Promise<void>
  /** Called after a row was written (the alert mailer). Never allowed to break the write. */
  onStored?: (event: AuditEvent, payload: Payload) => void
}

export function createAuditStoreSink(opts: AuditStoreOptions): AuditSink {
  const catalog = opts.catalog ?? DEFAULT_CATALOG
  return Object.freeze({
    append: async (event: AuditEvent, ctx?: { req?: unknown }): Promise<void> => {
      const req: any = ctx?.req
      const payload: Payload | null | undefined = req?.payload ?? opts.getPayload()
      if (!payload) throw auditUnavailable()
      const stored = canonicalizeEvent(event, catalog) // invalid events never reach the database
      try {
        await inTx(payload, req, async (txReq) => {
          if (opts.beforeWrite) await opts.beforeWrite()
          await runAsAuditWriter(() => (payload as any).create({ collection: AUDIT_COLLECTION, req: txReq, depth: 0, overrideAccess: true, data: eventToRow(stored) }))
        })
      } catch (e) {
        // Not forwarded to the caller (it could echo raw values), but recorded through the redacting error capture so the cause is findable.
        captureError({ category: 'system', severity: 'critical', module: 'audit', operation: 'append', error: e, context: { action: stored.action } })
        throw auditWriteFailed()
      }
      try { opts.onStored?.(stored, payload) } catch { /* best effort */ }
    },
  }) as AuditSink
}
