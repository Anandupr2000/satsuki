import type { CollectionConfig, Where } from 'payload'
import { exportEndpoint, networkOf } from '../lib/rbac/audit-store/export'
import { inAuditWriteScope, inInternalRead } from '../lib/rbac/audit-store/guard'
import { detailVisible, networkVisible, scopeFor, scopeWhere } from '../lib/rbac/audit-store/policy'
import { logCollectionRead, securityAlerts } from '../lib/rbac/audit-store/read'
import { can } from '../lib/rbac/engine'

const forbidden = () => Object.assign(new Error('The audit log cannot be changed.'), { status: 403, code: 'AUDIT_APPEND_ONLY' })
const never = () => false
// Before/after detail follows row visibility; IP and user agent are Super Admin only.
const detailAccess = ({ req, doc }: any) => (doc ? detailVisible(scopeFor(req.user), doc) : scopeFor(req.user).kind !== 'none')
const networkAccess = ({ req }: any) => networkVisible(scopeFor(req.user))

/**
 * Central, append-only audit history (B04B). Rows are created only by the audit sink (async-scope guard below), never
 * updated, never deleted, by any role, through REST, GraphQL (switched off for this collection), the Local API
 * (even with overrideAccess) or the admin UI. A database trigger repeats the UPDATE/DELETE refusal.
 */
export const AuditLog: CollectionConfig = {
  slug: 'audit-log',
  labels: { singular: 'Audit entry', plural: 'Audit log' },
  graphQL: false,
  timestamps: true,
  defaultSort: '-at',
  admin: {
    group: 'Administration', useAsTitle: 'action', defaultColumns: ['at', 'severity', 'category', 'action', 'outcome', 'actorName', 'resourceType'],
    description: 'Append-only history of security and business actions. Entries cannot be edited or deleted by anyone. Super Admins see everything; other roles see their own activity and the areas they work in.',
    hidden: ({ user }: any) => scopeFor(user).kind === 'none',
  },
  access: {
    read: ({ req }) => scopeWhere(scopeFor(req.user)) as boolean | Where,
    create: never, update: never, delete: never,
  },
  hooks: {
    beforeOperation: [
      async ({ operation, req }: any) => {
        if (operation === 'create') { if (!inAuditWriteScope()) throw forbidden(); return }
        if (['update', 'delete', 'login', 'refresh', 'forgotPassword', 'resetPassword'].includes(operation)) throw forbidden() // never, for anyone
        if (operation === 'read' && req?.user && !inInternalRead() && !inAuditWriteScope()) await logCollectionRead(req.user, req) // fail closed if the access record cannot be written
      },
    ],
    beforeChange: [({ operation }: any) => { if (operation !== 'create' || !inAuditWriteScope()) throw forbidden() }],
    beforeDelete: [() => { throw forbidden() }],
  },
  endpoints: [
    exportEndpoint,
    {
      path: '/alerts', method: 'get',
      handler: async (req) => {
        if (!can(req.user, 'audit.read.system')) return Response.json({ ok: false, code: 'FORBIDDEN' }, { status: 403, headers: { 'Cache-Control': 'no-store' } })
        const url = new URL(req.url ?? 'http://localhost')
        try {
          const res = await securityAlerts(req.payload, req.user, { limit: Number(url.searchParams.get('limit')) || undefined, since: url.searchParams.get('since') ?? undefined, network: networkOf(req.headers) })
          return Response.json({ ok: true, ...res }, { headers: { 'Cache-Control': 'no-store' } })
        } catch (e: any) { return Response.json({ ok: false, code: e?.code ?? 'FAILED' }, { status: e?.status ?? 500, headers: { 'Cache-Control': 'no-store' } }) }
      },
    },
  ],
  fields: [
    { name: 'eventId', type: 'text', required: true, unique: true, index: true, admin: { readOnly: true } },
    { name: 'at', type: 'date', required: true, index: true, admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'correlationId', type: 'text', required: true, index: true, admin: { readOnly: true } },
    { name: 'category', type: 'text', required: true, index: true, admin: { readOnly: true } },
    { name: 'action', type: 'text', required: true, index: true, admin: { readOnly: true } },
    { name: 'outcome', type: 'text', required: true, index: true, admin: { readOnly: true } },
    { name: 'severity', type: 'text', required: true, index: true, admin: { readOnly: true } },
    { name: 'retentionClass', type: 'text', required: true, admin: { readOnly: true, description: 'Retention target label only. Nothing is deleted automatically.' } },
    { name: 'actorId', type: 'text', index: true, admin: { readOnly: true } },
    { name: 'actorKind', type: 'text', required: true, admin: { readOnly: true } },
    { name: 'actorRole', type: 'text', admin: { readOnly: true } },
    { name: 'actorName', type: 'text', admin: { readOnly: true } },
    { name: 'permissionVersion', type: 'number', admin: { readOnly: true } },
    { name: 'resourceType', type: 'text', index: true, admin: { readOnly: true } },
    { name: 'resourceId', type: 'text', index: true, admin: { readOnly: true } },
    { name: 'reason', type: 'textarea', admin: { readOnly: true } },
    { name: 'before', type: 'json', access: { read: detailAccess }, admin: { readOnly: true } },
    { name: 'after', type: 'json', access: { read: detailAccess }, admin: { readOnly: true } },
    { name: 'ip', type: 'text', access: { read: networkAccess }, admin: { readOnly: true } },
    { name: 'userAgent', type: 'text', access: { read: networkAccess }, admin: { readOnly: true } },
  ],
}
