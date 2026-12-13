/**
 * B04A / AUD-01 — validated, sanitised event construction. PURE: no storage, no endpoint.
 * Output is the B02 `AuditEvent` shape unchanged, so B02 sinks/readers stay compatible.
 *
 * Trust model: `input` is what a CALLER proposes (action, outcome, resource, reason, before/after). Identity and time come
 * from `TrustedAuditContext`, which only server-side integration code may build from the authenticated request. Input that
 * tries to carry actor/time/id/network/correlation is REJECTED, not ignored. (Types and runtime checks cannot stop server
 * code from passing a bad context; B04B must construct it only from the authenticated request.)
 */
import { randomUUID } from 'node:crypto'
import { isIP } from 'node:net'
import { staffIdentity } from '../identity'
import type { AuditEvent, AuditOutcome } from '../audit'
import { DEFAULT_CATALOG, type AuditCatalog } from './catalog'
import type { AuditIssue } from './errors'
import { looksSecret, redactString, sanitizeBySchema, emptyReport, type RedactReport } from './redact'

export type TrustedAuditContext = {
  /** The authenticated request user (staff), or null for system work. Never taken from client input. */
  actor: unknown
  now: Date
  correlationId?: string
  network?: { ip?: unknown; userAgent?: unknown }
  newId?: () => string
}
export type FoundationAuditInput = {
  action: string
  outcome?: AuditOutcome
  resource?: { type: string; id?: string | number }
  reason?: unknown
  before?: unknown
  after?: unknown
}
export type BuildResult =
  | { ok: true; event: AuditEvent; report: RedactReport }
  | { ok: false; issues: readonly AuditIssue[] }

const INPUT_KEYS = new Set(['action', 'outcome', 'resource', 'reason', 'before', 'after'])
const OUTCOMES: readonly AuditOutcome[] = ['success', 'denied', 'failed']
const CORRELATION = /^[A-Za-z0-9_-]{8,64}$/
const RESOURCE_ID = /^[A-Za-z0-9_.:-]{1,120}$/
const MAX_REASON = 500

const cleanText = (s: string, max: number) => s.replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

export function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    for (const v of Object.values(o as object)) deepFreeze(v)
  }
  return o
}

export function buildAuditEvent(ctx: TrustedAuditContext, input: FoundationAuditInput, catalog: AuditCatalog = DEFAULT_CATALOG): BuildResult {
  const issues: AuditIssue[] = []
  const bad = (code: AuditIssue['code'], path: string) => { issues.push({ code, path }) }
  try {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, issues: [{ code: 'INVALID_INPUT', path: '' }] }
    for (const k of Object.keys(input)) if (!INPUT_KEYS.has(k)) bad('UNTRUSTED_FIELD', k) // actor/at/id/network/correlationId are never caller-supplied
    const entry = typeof input.action === 'string' ? catalog.get(input.action) : undefined
    if (!entry) { bad('UNKNOWN_ACTION', 'action'); return { ok: false, issues } } // unknown actions fail closed

    const outcome = input.outcome ?? 'success'
    if (!OUTCOMES.includes(outcome)) bad('INVALID_OUTCOME', 'outcome')

    // trusted time
    const nowOk = ctx?.now instanceof Date && !Number.isNaN(ctx.now.getTime())
    if (!nowOk) bad('INVALID_TIME', 'now')

    // trusted actor (reuses the B02 identity rules: only an active, role-holding `users` document is staff)
    const who = staffIdentity(ctx?.actor)
    const actorKind = who ? 'staff' : ctx?.actor ? 'anonymous' : 'system'
    if (!entry.actors.includes(actorKind)) bad('ACTOR_NOT_ALLOWED', 'actor')
    const actor: AuditEvent['actor'] = who
      ? { id: who.id, role: who.role, name: typeof (ctx.actor as any).name === 'string' ? cleanText((ctx.actor as any).name, 120) || null : null, permissionVersion: who.permissionVersion, kind: 'staff' }
      : { id: null, role: null, name: null, permissionVersion: null, kind: actorKind }

    // resource
    let resource: AuditEvent['resource']
    if (input.resource !== undefined) {
      const r = input.resource as any
      if (!r || typeof r !== 'object' || Array.isArray(r)) bad('INVALID_INPUT', 'resource')
      else {
        if (r.type !== entry.resource.type) bad('RESOURCE_MISMATCH', 'resource.type')
        const idOk = r.id === undefined || (typeof r.id === 'number' && Number.isFinite(r.id)) || (typeof r.id === 'string' && RESOURCE_ID.test(r.id))
        if (!idOk) bad('INVALID_RESOURCE_ID', 'resource.id')
        else resource = r.id === undefined ? { type: entry.resource.type } : { type: entry.resource.type, id: r.id }
      }
    }
    if (entry.resource.idRequired && outcome === 'success' && resource?.id === undefined) bad('RESOURCE_ID_REQUIRED', 'resource.id')

    // reason — same rule as B02 (min length, trimmed, 500 cap), applied to every outcome for compatibility
    let reason: string | undefined
    const rawReason = typeof input.reason === 'string' ? cleanText(input.reason, MAX_REASON * 2) : ''
    if (entry.reasonRequired && rawReason.length < 5) bad('REASON_REQUIRED', 'reason')
    else if (rawReason) {
      if (looksSecret(rawReason)) bad('REASON_CONTAINS_SECRET', 'reason') // rejected, not silently rewritten
      else reason = redactString(rawReason, MAX_REASON).value
    }

    // correlation id: caller-trusted server value or freshly generated; never free text
    const newId = ctx?.newId ?? randomUUID
    let correlationId = ctx?.correlationId
    if (correlationId !== undefined && !CORRELATION.test(correlationId)) { bad('INVALID_CORRELATION_ID', 'correlationId'); correlationId = undefined }

    if (issues.length) return { ok: false, issues }

    // sanitise before/after against the action allowlist
    const report = emptyReport()
    const b = sanitizeBySchema(entry.fields, input.before)
    const a = sanitizeBySchema(entry.fields, input.after)
    for (const r of [b.report, a.report]) { report.redacted += r.redacted; report.dropped += r.dropped; report.truncated += r.truncated; report.unsupported += r.unsupported }

    // restricted network detail: only for security-relevant actions, validated and minimal
    let network: AuditEvent['network']
    if (entry.captureNetwork && ctx.network) {
      const ip = typeof ctx.network.ip === 'string' && isIP(ctx.network.ip.trim()) ? ctx.network.ip.trim() : undefined
      const ua = typeof ctx.network.userAgent === 'string' ? cleanText(ctx.network.userAgent, 200) : undefined
      if (ip || ua) network = { ...(ip ? { ip } : {}), ...(ua ? { userAgent: ua } : {}) }
    }

    const event: AuditEvent = {
      id: newId(),
      at: ctx.now.toISOString(),
      correlationId: correlationId ?? newId(),
      category: entry.category,
      action: entry.action,
      outcome,
      actor,
      ...(resource ? { resource } : {}),
      ...(reason ? { reason } : {}),
      ...(b.value && Object.keys(b.value).length ? { before: b.value } : {}), // an all-dropped snapshot is omitted, not stored as {}
      ...(a.value && Object.keys(a.value).length ? { after: a.value } : {}),
      ...(network ? { network } : {}),
    }
    return { ok: true, event: deepFreeze(event), report }
  } catch {
    // Fail safe: anything unexpected is a rejection, never a partially built event.
    return { ok: false, issues: [{ code: 'INVALID_INPUT', path: '' }] }
  }
}
