/**
 * B04B — PURE audit policy: retention label, severity, who may read which events, how stored rows map to events.
 * No Payload, no database. Retention is a LABEL only (nothing is deleted automatically). Targets are not verified
 * statutory requirements (instructions section 6).
 */
import type { AuditCategory, AuditEvent } from '../audit'
import { can } from '../engine'
import { staffIdentity } from '../identity'

export const RETENTION: Readonly<Record<AuditCategory, string>> = Object.freeze({
  payment: '8y', order: '8y',
  staff: '7y', 'role-config': '7y', inventory: '7y', store: '7y', email: '7y', export: '7y', // store/email/export: owner decision Q2
  catalog: '2y', content: '2y',
  auth: '1y', security: '1y',
  system: '90d',
})
export const retentionOf = (category: AuditCategory): string => RETENTION[category] ?? '7y'

// ---------- severity ----------
export type Severity = 'info' | 'notice' | 'warning' | 'critical'
const CRITICAL = new Set(['staff.login.emergency', 'security.emergency.login'])
const WARNING = new Set(['security.lockout', 'staff.login.cooldown', 'audit.export', 'staff.superAdmin.appoint', 'staff.role.assign', 'staff.deactivate', 'payment.master.switch', 'payment.gateway.switch'])
export function severityOf(e: { action: string; outcome: string; category: string }): Severity {
  if (CRITICAL.has(e.action)) return 'critical'
  if (WARNING.has(e.action) || e.action.startsWith('role-config.')) return 'warning'
  if (e.category === 'security') return e.outcome === 'success' ? 'notice' : 'warning'
  if (e.outcome === 'denied' || e.outcome === 'failed') return 'notice'
  if (e.category === 'payment' || e.category === 'store') return 'notice'
  return 'info'
}
/** Actions whose own code already sends an alert email (B03 Users.ts); the store must not send a second one. */
export const ALREADY_EMAILED = new Set(['staff.login.cooldown', 'staff.login.emergency'])
export const shouldEmail = (e: { action: string; outcome: string; category: string }): boolean => {
  const s = severityOf(e)
  return (s === 'warning' || s === 'critical') && !ALREADY_EMAILED.has(e.action)
}
/** Email text: no account, order, role, address or reason detail. */
export const ALERT_SUBJECT = 'SATSUKI security notice'
export const alertText = (category: string): string =>
  `A security-relevant event (${String(category).replace(/[^a-z-]/gi, '')}) was recorded in the SATSUKI audit log.\nSign in to the admin and open the Audit log to review it.\nThis message deliberately contains no account, order or payment details.`

// ---------- scope ----------
/** Categories a role may see (rows) when it holds the matching permission. Everything else: own events only. */
export const CATEGORY_PERMISSION: Readonly<Partial<Record<AuditCategory, string>>> = Object.freeze({
  order: 'orders.read', payment: 'payments.read', inventory: 'inventory.read', catalog: 'catalog.read', content: 'content.site.edit',
})
export type Scope =
  | { kind: 'none' }
  | { kind: 'all' }
  | { kind: 'scoped'; actorId: string; categories: AuditCategory[] }

export function scopeFor(user: unknown): Scope {
  const who = staffIdentity(user)
  if (!who) return { kind: 'none' }
  if (can(user, 'audit.read.system')) return { kind: 'all' }
  if (!can(user, 'audit.read.scoped')) return { kind: 'none' }
  const categories = (Object.entries(CATEGORY_PERMISSION) as [AuditCategory, string][]).filter(([, perm]) => can(user, perm)).map(([c]) => c)
  return { kind: 'scoped', actorId: String(who.id), categories }
}
/** Payload `where` (or boolean) for the audit collection. */
export function scopeWhere(scope: Scope): boolean | Record<string, unknown> {
  if (scope.kind === 'none') return false
  if (scope.kind === 'all') return true
  const own = { actorId: { equals: scope.actorId } }
  return scope.categories.length ? { or: [own, { category: { in: scope.categories } }] } : own
}
/** May this scope see the row at all? (mirrors `scopeWhere`, used for single-record checks and tests) */
export const rowVisible = (scope: Scope, row: { actorId?: unknown; category?: unknown }): boolean =>
  scope.kind === 'all' || (scope.kind === 'scoped' && (String(row.actorId) === scope.actorId || scope.categories.includes(row.category as AuditCategory)))
/** Before/after detail follows row visibility; network detail (IP, user agent) is Super Admin only. */
export const detailVisible = rowVisible
export const networkVisible = (scope: Scope): boolean => scope.kind === 'all'

/** Reading this needs an access record (restricted financial / security detail). */
export function restrictedArea(scope: Scope, categories?: readonly string[]): { area: string; recordType: string } | null {
  if (scope.kind === 'all') return { area: 'audit-log', recordType: 'system-history' }
  if (scope.kind === 'scoped' && scope.categories.includes('payment') && (!categories || categories.includes('payment'))) return { area: 'audit-log', recordType: 'financial-activity' }
  return null
}

// ---------- stored row <-> event ----------
export type AuditRow = {
  eventId: string; at: string; correlationId: string; category: string; action: string; outcome: string; severity: string; retentionClass: string
  actorId?: string | null; actorKind: string; actorRole?: string | null; actorName?: string | null; permissionVersion?: number | null
  resourceType?: string | null; resourceId?: string | null; reason?: string | null; before?: unknown; after?: unknown; ip?: string | null; userAgent?: string | null
}
export function eventToRow(e: AuditEvent): AuditRow {
  return {
    eventId: e.id, at: e.at, correlationId: e.correlationId, category: e.category, action: e.action, outcome: e.outcome,
    severity: severityOf(e), retentionClass: retentionOf(e.category),
    actorId: e.actor.id == null ? null : String(e.actor.id), actorKind: e.actor.kind, actorRole: e.actor.role, actorName: e.actor.name, permissionVersion: e.actor.permissionVersion,
    resourceType: e.resource?.type ?? null, resourceId: e.resource?.id == null ? null : String(e.resource.id),
    reason: e.reason ?? null, before: e.before ?? null, after: e.after ?? null, ip: e.network?.ip ?? null, userAgent: e.network?.userAgent ?? null,
  }
}
export function rowToEvent(r: Partial<AuditRow>, opts: { network?: boolean } = {}): AuditEvent {
  const at = new Date(String(r.at)).toISOString()
  const e: AuditEvent = {
    id: String(r.eventId), at, correlationId: String(r.correlationId), category: r.category as AuditCategory, action: String(r.action), outcome: r.outcome as AuditEvent['outcome'],
    actor: { id: r.actorId ?? null, role: r.actorRole ?? null, name: r.actorName ?? null, permissionVersion: r.permissionVersion ?? null, kind: (r.actorKind ?? 'system') as AuditEvent['actor']['kind'] },
    ...(r.resourceType ? { resource: { type: r.resourceType, ...(r.resourceId != null ? { id: r.resourceId } : {}) } } : {}),
    ...(r.reason ? { reason: r.reason } : {}),
    ...(r.before != null ? { before: r.before } : {}),
    ...(r.after != null ? { after: r.after } : {}),
    ...(opts.network && (r.ip || r.userAgent) ? { network: { ...(r.ip ? { ip: r.ip } : {}), ...(r.userAgent ? { userAgent: r.userAgent } : {}) } } : {}),
  }
  return e
}
