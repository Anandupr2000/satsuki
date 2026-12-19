import type { CollectionConfig } from 'payload'
import { adminOnly } from '../lib/access'
import type { Endpoint } from 'payload'
import { isAdminUser } from '../lib/access'
import { recordAudit } from '../lib/rbac/audit'
import { sameOrigin } from '../lib/rbac/roleConfigEndpoints'
import { requeueDead } from '../lib/obs/worker'
import { CATEGORIES, SEVERITIES, captureError, flushCaptures } from '../lib/obs/capture'
import { flushErrorBacklog } from '../lib/obs/store'

// OBS-01. One row per DISTINCT problem (fingerprint) with counters; this table is the source of truth, Google Sheets is a copy.
// Written only by server code (src/lib/obs/store.ts). Super Admin can read; acknowledging/resolving goes through the
// audited endpoints, never a direct update. Values are redacted before they get here.
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: { 'Cache-Control': 'no-store' } })
const guard = (req: any) => (req.user && req.user.collection === 'users' && isAdminUser(req.user) && sameOrigin(req) ? { ...req.user, collection: 'users' } : null)
const endpoints: Endpoint[] = [
  // acknowledge / resolve / reopen: Super Admin only, audited, and queued to refresh the sheet row
  { path: '/:id/status', method: 'post', handler: async (req) => {
    const actor = guard(req); if (!actor) return json({ ok: false, code: 'FORBIDDEN' }, 403)
    const body: any = await (req as any).json().catch(() => ({}))
    const status = String(body?.status ?? '')
    if (!['open', 'acknowledged', 'resolved'].includes(status)) return json({ ok: false, code: 'BAD_STATUS' }, 400)
    const id = String(req.routeParams?.id ?? '')
    const row: any = await req.payload.findByID({ collection: 'error-events' as any, id, depth: 0, overrideAccess: true }).catch(() => null)
    if (!row) return json({ ok: false, code: 'NOT_FOUND' }, 404)
    try {
      await recordAudit(actor, { category: 'system', action: 'system.error.status', resource: { type: 'error-event', id }, after: { status } })
      await req.payload.update({ collection: 'error-events' as any, id, depth: 0, overrideAccess: true, data: { status, statusBy: String(actor.id), resolvedAt: status === 'resolved' ? new Date().toISOString() : null, ...(row.sheetState === 'sent' || row.sheetState === 'dead' ? { sheetState: 'pending', sheetAttempts: 0, sheetNextAttemptAt: new Date().toISOString() } : {}) } as any })
      return json({ ok: true })
    } catch (error) { captureError({ category: 'system', severity: 'error', module: 'error-events', operation: 'status', error }); return json({ ok: false, code: 'FAILED' }, 500) }
  } },
  // Test button: records one harmless error through the real pipeline so the whole path (capture, collection, sheet) can be checked.
  // Same problem every time on purpose: clicking again raises `occurrences` instead of adding rows. `critical` is not offered (it would email Super Admins).
  { path: '/test', method: 'post', handler: async (req) => {
    const actor = guard(req); if (!actor) return json({ ok: false, code: 'FORBIDDEN' }, 403)
    const body: any = await (req as any).json().catch(() => ({}))
    const severity = ['info', 'warning', 'error'].includes(body?.severity) ? body.severity : 'warning'
    try {
      const id = captureError({ category: 'system', severity, module: 'admin-test', operation: `test-button-${severity}`, message: `Test error from the Errors page (${severity})` })
      const fail = (code: string) => { captureError({ category: 'system', severity: 'error', module: 'error-events', operation: 'test-endpoint', message: `Test error endpoint failed: ${code}` }); return json({ ok: false, code }, 500) }
      if (!id) return fail('NOT_CAPTURED')
      await flushCaptures(3000)
      await flushErrorBacklog(req.payload) // SQLite (development) keeps events in memory until here; PostgreSQL has already written
      const row: any = (await req.payload.find({ collection: 'error-events' as any, depth: 0, limit: 1, overrideAccess: true, where: { lastEventId: { equals: id } } as any })).docs[0]
      if (!row) return fail('NOT_STORED')
      return json({ ok: true, id: row.id, occurrences: row.occurrences, severity: row.severity, sheetState: row.sheetState })
    } catch (error) {
      // a 500 we answer ourselves never reaches Next's error hook, so it is recorded here, with the real cause
      captureError({ category: 'system', severity: 'error', module: 'error-events', operation: 'test-endpoint', error })
      return json({ ok: false, code: 'FAILED' }, 500)
    }
  } },
  { path: '/requeue-dead', method: 'post', handler: async (req) => {
    const actor = guard(req); if (!actor) return json({ ok: false, code: 'FORBIDDEN' }, 403)
    try { const count = await requeueDead(req.payload); await recordAudit(actor, { category: 'system', action: 'system.error.requeue', resource: { type: 'error-event' }, after: { count } }); return json({ ok: true, count }) } catch (error) { captureError({ category: 'system', severity: 'error', module: 'error-events', operation: 'requeue-dead', error }); return json({ ok: false, code: 'FAILED' }, 500) }
  } },
]

export const ErrorEvents: CollectionConfig = {
  slug: 'error-events',
  labels: { singular: 'Error', plural: 'Errors' },
  admin: { components: { beforeList: ['/components/admin/ErrorTestButton#ErrorTestButton'] }, group: 'Administration', useAsTitle: 'message', defaultColumns: ['lastSeenAt', 'severity', 'category', 'module', 'occurrences', 'status', 'sheetState'], description: 'Failures captured across the site (redacted). Super Administrator only. A copy goes to the configured Google Sheet.' },
  endpoints,
  access: { read: adminOnly, create: () => false, update: () => false, delete: () => false },
  fields: [
    { name: 'fingerprint', type: 'text', required: true, unique: true, index: true },
    { name: 'category', type: 'select', required: true, index: true, options: [...CATEGORIES] },
    { name: 'severity', type: 'select', required: true, index: true, options: [...SEVERITIES] },
    { name: 'module', type: 'text', required: true },
    { name: 'operation', type: 'text' },
    { name: 'environment', type: 'text' },
    { name: 'message', type: 'text', required: true },
    { name: 'stack', type: 'textarea' },
    { name: 'entityRef', type: 'text' },
    { name: 'firstSeenAt', type: 'date', required: true, index: true },
    { name: 'lastSeenAt', type: 'date', required: true, index: true },
    { name: 'occurrences', type: 'number', required: true, defaultValue: 1 },
    { name: 'lastEventId', type: 'text' },
    { name: 'lastCorrelationId', type: 'text' },
    { name: 'recent', type: 'json', admin: { description: 'Bounded sample of the last occurrences (time and event id).' } },
    { name: 'status', type: 'select', required: true, defaultValue: 'open', index: true, options: ['open', 'acknowledged', 'resolved'] },
    { name: 'statusBy', type: 'text' },
    { name: 'resolvedAt', type: 'date', index: true },
    { name: 'alertedAt', type: 'date' },
    { name: 'sheetState', type: 'select', required: true, defaultValue: 'pending', index: true, options: ['pending', 'processing', 'sent', 'dead', 'skipped'] },
    { name: 'sheetAttempts', type: 'number', defaultValue: 0 },
    { name: 'sheetNextAttemptAt', type: 'date', index: true },
    { name: 'sheetLockToken', type: 'text' },
    { name: 'sheetLockedUntil', type: 'date' },
    { name: 'sheetLastSentAt', type: 'date' },
    { name: 'sheetLastError', type: 'text' },
    { name: 'overviewRow', type: 'number' },
    { name: 'categoryRow', type: 'number' },
    { name: 'statusSynced', type: 'text', admin: { description: 'The status last written to the sheet.' } },
  ],
}
