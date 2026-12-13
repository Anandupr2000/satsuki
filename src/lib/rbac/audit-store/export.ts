/**
 * B04B — audit export (CSV / JSON). Super Admin only, mandatory reason and explicit confirmation, built on demand in memory
 * and returned in the response: nothing is written to disk. The export itself is audited BEFORE any data is returned; if
 * that record cannot be written, nothing is returned (fail closed). The audit entry holds format, count and filters only.
 */
import type { Endpoint, Payload } from 'payload'
import { recordAudit, requireReason } from '../audit'
import { AUDIT_CATEGORIES } from '../audit-foundation/catalog'
import { AuditExportError, DEFAULT_MAX_EXPORT_RECORDS, serializeAuditCsv, serializeAuditJson } from '../audit-foundation/export'
import { can } from '../engine'
import { auditDenied } from './denied'
import { runInternalRead } from './guard'
import { rowToEvent } from './policy'
import { AUDIT_COLLECTION } from './sink'

export type ExportInput = {
  format: unknown; reason: unknown; confirm: unknown
  filters?: { from?: unknown; to?: unknown; categories?: unknown }
  network?: { ip?: string; userAgent?: string }
  maxRecords?: number
}
export type ExportResult =
  | { ok: true; body: string; contentType: string; filename: string; count: number }
  | { ok: false; status: number; code: string; message: string }

const fail = (status: number, code: string, message: string): ExportResult => ({ ok: false, status, code, message })
const day = (iso: string) => iso.slice(0, 10).replace(/-/g, '')

export function parseExportFilters(f: ExportInput['filters']): { ok: true; from?: string; to?: string; categories?: string[] } | { ok: false } {
  const out: { from?: string; to?: string; categories?: string[] } = {}
  for (const k of ['from', 'to'] as const) {
    const v = f?.[k]
    if (v == null || v === '') continue
    if (typeof v !== 'string' || Number.isNaN(Date.parse(v))) return { ok: false }
    out[k] = new Date(v).toISOString()
  }
  if (f?.categories != null) {
    if (!Array.isArray(f.categories) || f.categories.length > 20 || !f.categories.every((c) => typeof c === 'string' && (AUDIT_CATEGORIES as readonly string[]).includes(c))) return { ok: false }
    if (f.categories.length) out.categories = [...new Set(f.categories as string[])]
  }
  return { ok: true, ...out }
}

export async function exportAudit(payload: Payload, actor: unknown, input: ExportInput, now: Date = new Date()): Promise<ExportResult> {
  const format = input?.format === 'csv' || input?.format === 'json' ? input.format : null
  const base = { category: 'export' as const, action: 'audit.export', resource: { type: 'audit-export' }, network: input?.network }

  if (!can(actor, 'audit.export')) {
    await auditDenied(actor, { ...base, reason: input?.reason, after: { format: format ?? undefined } })
    return fail(403, 'FORBIDDEN', 'You do not have permission to do that.')
  }
  if (!format) return fail(400, 'BAD_FORMAT', 'Choose CSV or JSON.')
  const filters = parseExportFilters(input.filters)
  if (!filters.ok) return fail(400, 'BAD_FILTER', 'The date range or categories are not valid.')

  let reason: string | undefined
  try { reason = requireReason('audit.export', input.reason) } catch {
    await auditDenied(actor, { ...base, after: { format } }) // no valid reason: recorded as security.access.restricted (Q1)
    return fail(400, 'REASON_REQUIRED', 'A reason is required for this action.')
  }
  if (input.confirm !== true) {
    await auditDenied(actor, { ...base, reason, after: { format } })
    return fail(400, 'CONFIRMATION_REQUIRED', 'Please confirm the export.')
  }

  const meta = { format, categories: filters.categories, from: filters.from, to: filters.to }
  const and: Record<string, unknown>[] = []
  if (filters.from) and.push({ at: { greater_than_equal: filters.from } })
  if (filters.to) and.push({ at: { less_than_equal: filters.to } })
  if (filters.categories) and.push({ category: { in: filters.categories } })
  const where = and.length ? { and } : undefined
  const max = input.maxRecords ?? DEFAULT_MAX_EXPORT_RECORDS
  const record = (outcome: 'success' | 'failed', recordCount: number) =>
    recordAudit(actor, { ...base, outcome, reason, after: { ...meta, recordCount } })

  let count = 0
  let body: string
  try {
    count = ((await runInternalRead(() => (payload as any).count({ collection: AUDIT_COLLECTION, where, overrideAccess: true }))) as { totalDocs: number }).totalDocs
    if (count > max) throw new AuditExportError('TOO_MANY_RECORDS', 'Too many records for one export; narrow the filters.')
    const events = []
    for (let page = 1; events.length < count; page++) {
      const res: any = await runInternalRead(() => (payload as any).find({ collection: AUDIT_COLLECTION, where, sort: 'at', limit: 500, page, depth: 0, overrideAccess: true }))
      for (const d of res.docs) events.push(rowToEvent(d, { network: false })) // IP / user agent are never exported
      if (!res.hasNextPage) break
    }
    body = format === 'csv' ? serializeAuditCsv(events, { maxRecords: max, includeNetwork: false }) : serializeAuditJson(events, { maxRecords: max, includeNetwork: false, pretty: true })
    count = events.length
  } catch (e: any) {
    try { await record('failed', count) } catch { /* the failure response below is the answer either way */ }
    return e instanceof AuditExportError && e.code === 'TOO_MANY_RECORDS' ? fail(413, 'EXPORT_TOO_LARGE', e.message) : fail(500, 'EXPORT_FAILED', 'The export could not be created.')
  }
  try { await record('success', count) } catch { return fail(503, 'AUDIT_WRITE_FAILED', 'The audit record could not be saved, so this action was stopped.') }
  return { ok: true, body, count, contentType: format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8', filename: `satsuki-audit-${day(now.toISOString())}-${now.toISOString().slice(11, 16).replace(':', '')}.${format}` }
}

// ---------------------------------------------------------------- HTTP
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
/** Cookie-authenticated POSTs must come from this site. A missing Origin (non-browser client) is allowed: it cannot ride a cookie. */
export function sameOrigin(headers: Headers): boolean {
  const origin = headers.get('origin'); if (!origin) return true
  try { return new URL(origin).host === (headers.get('host') ?? '') } catch { return false }
}
export const networkOf = (headers: Headers): { ip?: string; userAgent?: string } => ({
  ip: process.env.TRUST_PROXY === 'true' ? headers.get('x-forwarded-for')?.split(',')[0]?.trim() : undefined,
  userAgent: headers.get('user-agent') ?? undefined,
})

export const exportEndpoint: Endpoint = {
  path: '/export', method: 'post',
  handler: async (req) => {
    if (!sameOrigin(req.headers)) return json({ ok: false, code: 'FORBIDDEN', message: 'Request not allowed.' }, 403)
    let body: any = {}
    try { const b = await (req as any).json(); if (b && typeof b === 'object') body = b } catch { /* empty */ }
    const res = await exportAudit(req.payload, req.user, { format: body.format, reason: body.reason, confirm: body.confirm, filters: body.filters, network: networkOf(req.headers) })
    if (!res.ok) return json({ ok: false, code: res.code, message: res.message }, res.status)
    return new Response(res.body, { status: 200, headers: { 'Content-Type': res.contentType, 'Content-Disposition': `attachment; filename="${res.filename}"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })
  },
}
