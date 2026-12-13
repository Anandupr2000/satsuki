/**
 * B04B — scoped reads of the audit history. Super Admin: everything. Everyone else with `audit.read.scoped`: their own
 * events plus the categories their permissions cover (see policy.ts). Reading restricted financial / security history is
 * itself audited (`security.access.restricted`); if that record cannot be written, the read is refused (fail closed).
 */
import type { Payload } from 'payload'
import { recordAudit, type AuditEvent } from '../audit'
import { AUDIT_CATEGORIES } from '../audit-foundation/catalog'
import { runInternalRead } from './guard'
import { detailVisible, networkVisible, restrictedArea, rowToEvent, scopeFor, scopeWhere, type AuditRow, type Scope, type Severity } from './policy'
import { AUDIT_COLLECTION } from './sink'

export type AuditFilters = {
  category?: string; action?: string; outcome?: string; severity?: string
  actorId?: string | number; resourceType?: string; resourceId?: string | number; from?: string; to?: string
}
export type AuditView = AuditEvent & { severity: Severity; retentionClass: string }
export type Network = { ip?: string; userAgent?: string }

const OUTCOMES = ['success', 'denied', 'failed']
const SEVERITIES = ['info', 'notice', 'warning', 'critical']
const text = (v: unknown, max = 120): string | undefined => (typeof v === 'string' || typeof v === 'number') && String(v).trim() ? String(v).trim().slice(0, max) : undefined
const stamp = (v: unknown): string | undefined => { const s = text(v, 40); return s && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : undefined }

/** Builds the Payload `where` conditions for validated filters. Unknown values are ignored, never passed to the query. */
export function filterConditions(f: AuditFilters = {}): Record<string, unknown>[] {
  const c: Record<string, unknown>[] = []
  if (f.category && (AUDIT_CATEGORIES as readonly string[]).includes(f.category)) c.push({ category: { equals: f.category } })
  if (f.outcome && OUTCOMES.includes(f.outcome)) c.push({ outcome: { equals: f.outcome } })
  if (f.severity && SEVERITIES.includes(f.severity)) c.push({ severity: { equals: f.severity } })
  const action = text(f.action); if (action && /^[A-Za-z0-9.-]{1,100}$/.test(action)) c.push({ action: { equals: action } })
  const actor = text(f.actorId); if (actor) c.push({ actorId: { equals: actor } })
  const rt = text(f.resourceType); if (rt && /^[a-z][a-z0-9-]{1,40}$/.test(rt)) c.push({ resourceType: { equals: rt } })
  const rid = text(f.resourceId); if (rid && /^[A-Za-z0-9_.:-]{1,120}$/.test(rid)) c.push({ resourceId: { equals: rid } })
  const from = stamp(f.from); if (from) c.push({ at: { greater_than_equal: from } })
  const to = stamp(f.to); if (to) c.push({ at: { less_than_equal: to } })
  return c
}
export const buildWhere = (scope: Scope, f?: AuditFilters): { and: Record<string, unknown>[] } | null => {
  const w = scopeWhere(scope)
  if (w === false) return null
  return { and: [...(w === true ? [] : [w as Record<string, unknown>]), ...filterConditions(f)] }
}

/** Writes the access record for a restricted read. Throws (fail closed) when audit is unavailable. */
export async function recordRestrictedAccess(user: unknown, info: { area: string; recordType: string }, network?: Network, req?: unknown): Promise<void> {
  await recordAudit(user, { category: 'security', action: 'security.access.restricted', resource: { type: 'restricted-record' }, after: info, network }, { req })
}

export function toView(row: any, scope: Scope): AuditView {
  const showDetail = detailVisible(scope, row)
  const e = rowToEvent({ ...row, before: showDetail ? row.before : null, after: showDetail ? row.after : null }, { network: networkVisible(scope) })
  return { ...e, severity: row.severity, retentionClass: row.retentionClass }
}

export async function readAudit(payload: Payload, user: unknown, opts: { filters?: AuditFilters; page?: number; limit?: number; network?: Network } = {}) {
  const scope = scopeFor(user)
  const where = buildWhere(scope, opts.filters)
  if (!where) throw Object.assign(new Error('You do not have permission to do that.'), { status: 403, code: 'FORBIDDEN' })
  const area = restrictedArea(scope, opts.filters?.category ? [opts.filters.category] : undefined)
  if (area) await recordRestrictedAccess(user, area, opts.network)
  const limit = Math.min(Math.max(Math.trunc(Number(opts.limit) || 25), 1), 100)
  const res: any = await runInternalRead(() => (payload as any).find({ collection: AUDIT_COLLECTION, where, sort: '-at', limit, page: Math.max(Math.trunc(Number(opts.page) || 1), 1), depth: 0, overrideAccess: true }))
  return { docs: (res.docs as any[]).map((d) => toView(d, scope)), totalDocs: res.totalDocs as number, page: res.page as number, scope: scope.kind }
}

/** In-app security alerts: Super Admin only. Recent security-category events and anything of warning/critical severity. */
export async function securityAlerts(payload: Payload, user: unknown, opts: { limit?: number; since?: string; network?: Network } = {}) {
  const scope = scopeFor(user)
  if (scope.kind !== 'all') throw Object.assign(new Error('You do not have permission to do that.'), { status: 403, code: 'FORBIDDEN' })
  await recordRestrictedAccess(user, { area: 'security-alerts', recordType: 'security-events' }, opts.network)
  const since = stamp(opts.since)
  const where = { and: [{ or: [{ category: { equals: 'security' } }, { severity: { in: ['warning', 'critical'] } }] }, ...(since ? [{ at: { greater_than_equal: since } }] : [])] }
  const res: any = await runInternalRead(() => (payload as any).find({ collection: AUDIT_COLLECTION, where, sort: '-at', limit: Math.min(Math.max(Math.trunc(Number(opts.limit) || 20), 1), 100), depth: 0, overrideAccess: true }))
  return { docs: (res.docs as any[]).map((d) => toView(d, scope)), totalDocs: res.totalDocs as number }
}

// ---- used by the collection's read hook (REST, GraphQL-free, admin list) ----
const lastLogged = new Map<string, number>()
export const ACCESS_LOG_INTERVAL_MS = 60_000
/** Admin/REST reads: one access record per person and area per minute (so paging a list does not flood the log). */
export async function logCollectionRead(user: unknown, req: any, now = Date.now()): Promise<void> {
  const scope = scopeFor(user)
  if (scope.kind === 'none') return // access control refuses it anyway
  const area = restrictedArea(scope)
  if (!area) return
  const key = `${(user as any)?.id}:${area.recordType}`
  const prev = lastLogged.get(key)
  if (prev !== undefined && now - prev < ACCESS_LOG_INTERVAL_MS) return
  await recordRestrictedAccess(user, area, undefined, undefined)
  lastLogged.set(key, now)
  if (lastLogged.size > 500) for (const [k, t] of lastLogged) if (now - t > ACCESS_LOG_INTERVAL_MS) lastLogged.delete(k)
}
export const resetAccessLogThrottle = () => lastLogged.clear()
