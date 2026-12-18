import { randomUUID } from 'node:crypto'
import { staffIdentity } from './identity'

/**
 * Audit CONTRACT (B02). Defines what an audit record is, how it is sanitised and how callers must use it.
 * Durable, append-only storage is built in B04 behind `AuditSink`; until a sink is installed, mandatory
 * auditing FAILS CLOSED (the sensitive action must not proceed), it never silently skips.
 *
 * Rules carried by the contract:
 *  - append-only: the interface has `append` only; no update/delete, for any role including Super Admin;
 *  - immutable actor snapshot: id, role and name AT THE TIME, plus the permission version in force;
 *  - UTC timestamp, correlation ID, outcome, sanitised before/after, mandatory reason for listed actions;
 *  - never secrets, tokens, password material or raw evidence; PII kept to what the event needs;
 *  - sensitive change + audit write must be one atomic unit (the sink receives the same `req`/transaction).
 */
export type AuditCategory = 'staff' | 'role-config' | 'auth' | 'catalog' | 'inventory' | 'order' | 'payment' | 'store' | 'content' | 'email' | 'export' | 'security' | 'system'
export type AuditOutcome = 'success' | 'denied' | 'failed'

export type AuditEvent = {
  id: string
  at: string // UTC ISO-8601
  correlationId: string
  category: AuditCategory
  action: string // e.g. "staff.deactivate"
  outcome: AuditOutcome
  actor: { id: string | number | null; role: string | null; name: string | null; permissionVersion: number | null; kind: 'staff' | 'system' | 'anonymous' }
  resource?: { type: string; id?: string | number }
  reason?: string
  before?: unknown
  after?: unknown
  /** Restricted: only for relevant security events. */
  network?: { ip?: string; userAgent?: string }
}

export interface AuditSink {
  /** Must resolve only once the record is durably stored in the caller's transaction. Never updates or deletes. */
  append(event: AuditEvent, ctx?: { req?: unknown }): Promise<void>
}

/** Actions that cannot proceed without a human-readable reason (instructions section 6). */
export const REASON_REQUIRED_ACTIONS: ReadonlySet<string> = new Set([
  'staff.activate', 'staff.deactivate', 'staff.role.assign',
  'role-config.publish', 'role-config.restore', 'role-config.reset',
  'payment.manualConfirm', 'inventory.adjust',
  'order.cancel', 'order.shipping.correct', 'order.tracking.correct', 'finance.correct',
  'audit.export', 'staff.credentials.change',
  'payment.master.switch', 'payment.gateway.switch', 'store.availability.set',
  'staff.resetPassword.admin', 'staff.superAdmin.appoint',
  'staff.emailChange.request', 'staff.emailChange.reject',
])

export const MIN_REASON_LENGTH = 5
export function requireReason(action: string, reason: unknown): string | undefined {
  if (!REASON_REQUIRED_ACTIONS.has(action)) return typeof reason === 'string' && reason.trim() ? reason.trim().slice(0, 500) : undefined
  const r = typeof reason === 'string' ? reason.trim() : ''
  if (r.length < MIN_REASON_LENGTH) throw Object.assign(new Error('A reason is required for this action.'), { status: 400, code: 'REASON_REQUIRED' })
  return r.slice(0, 500)
}

// ---------- sanitising ----------
const SECRET_KEY = /pass(word)?|secret|token|api[-_]?key|authorization|cookie|session|hash|salt|cipher|private[-_]?key|credential|otp|signature|cvv|card/i
const MAX_STRING = 500
const MAX_DEPTH = 6

export function sanitize(value: unknown, depth = 0): unknown {
  if (value == null || typeof value === 'number' || typeof value === 'boolean') return value
  if (typeof value === 'string') return value.length > MAX_STRING ? value.slice(0, MAX_STRING) + '…[truncated]' : value
  if (depth >= MAX_DEPTH) return '[depth limit]'
  if (Array.isArray(value)) return value.slice(0, 100).map((v) => sanitize(v, depth + 1))
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = SECRET_KEY.test(k) ? '[redacted]' : sanitize(v, depth + 1)
    return out
  }
  return '[unsupported]'
}

export type AuditInput = {
  category: AuditCategory
  action: string
  outcome?: AuditOutcome
  resource?: { type: string; id?: string | number }
  reason?: unknown
  before?: unknown
  after?: unknown
  correlationId?: string
  network?: { ip?: string; userAgent?: string }
  now?: Date
}

/** Builds the immutable event. `actor` is the request user (staff), or null for system/anonymous work. */
export function buildAuditEvent(actor: any, input: AuditInput): AuditEvent {
  const who = staffIdentity(actor)
  return {
    id: randomUUID(),
    at: (input.now ?? new Date()).toISOString(),
    correlationId: input.correlationId ?? randomUUID(),
    category: input.category,
    action: input.action,
    outcome: input.outcome ?? 'success',
    actor: who
      ? { id: who.id, role: who.role, name: typeof actor.name === 'string' ? actor.name.slice(0, 120) : null, permissionVersion: who.permissionVersion, kind: 'staff' }
      : { id: null, role: null, name: null, permissionVersion: null, kind: actor ? 'anonymous' : 'system' },
    resource: input.resource,
    reason: requireReason(input.action, input.reason),
    before: input.before === undefined ? undefined : sanitize(input.before),
    after: input.after === undefined ? undefined : sanitize(input.after),
    network: input.network,
  }
}

// Kept on globalThis: Next bundles Payload's init and each route separately, so plain module state is not shared between them.
const g = globalThis as unknown as { __satsukiAuditSink?: AuditSink | null }
export const installAuditSink = (s: AuditSink | null) => { g.__satsukiAuditSink = s }

/**
 * Records an event through the installed sink. With no sink installed this THROWS, so a mandatory audit can never be
 * skipped by accident: callers that must audit just call it before/inside the change and let the error stop the action.
 */
export async function recordAudit(actor: any, input: AuditInput, ctx?: { req?: unknown }): Promise<AuditEvent> {
  const event = buildAuditEvent(actor, input)
  const sink = g.__satsukiAuditSink
  if (!sink) throw Object.assign(new Error('Audit is not available, so this action was stopped.'), { status: 503, code: 'AUDIT_UNAVAILABLE' })
  await sink.append(event, ctx)
  return event
}

// ---------- export safety ----------
/** Neutralises spreadsheet formulas (cells starting with = + - @ tab or CR) and quotes for CSV. */
export function csvCell(value: unknown): string {
  let s = value == null ? '' : typeof value === 'string' ? value : JSON.stringify(value)
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}
export const csvRow = (cells: unknown[]) => cells.map(csvCell).join(',')

/** In-memory sink for tests and local fixtures. Append-only by construction. */
export class MemoryAuditSink implements AuditSink {
  private events: AuditEvent[] = []
  async append(event: AuditEvent) { this.events.push(Object.freeze({ ...event }) as AuditEvent) }
  list(): readonly AuditEvent[] { return [...this.events] }
}

/**
 * Best-effort recording for events that must NOT block people from signing in or recovering access
 * (successful/failed sign-ins, self-service resets). Mandatory audits use `recordAudit`, which fails closed.
 * Returns whether the event was stored.
 */
export async function tryAudit(actor: any, input: AuditInput, ctx?: { req?: unknown }): Promise<boolean> {
  try { await recordAudit(actor, input, ctx); return true } catch { return false }
}
