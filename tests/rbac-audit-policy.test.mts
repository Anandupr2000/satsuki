// B04B (pure): retention, severity, scope, row mapping, event canonicalisation, file links, alert text. No database.
// Run: node --import tsx --test tests/rbac-audit-policy.test.mts
import { signedIn } from './helpers/roleConfig.mts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { retentionOf, severityOf, shouldEmail, alertText, scopeFor, scopeWhere, rowVisible, networkVisible, restrictedArea, eventToRow, rowToEvent, RETENTION } from '../src/lib/rbac/audit-store/policy.ts'
import { canonicalizeEvent } from '../src/lib/rbac/audit-store/sink.ts'
import { filterConditions, buildWhere } from '../src/lib/rbac/audit-store/read.ts'
import { parseExportFilters } from '../src/lib/rbac/audit-store/export.ts'
import { signFileLink, verifyFileLink, canOpenPrivateFile } from '../src/lib/rbac/files.ts'
import { AUDIT_CATEGORIES } from '../src/lib/rbac/audit-foundation/catalog.ts'
import { buildAuditEvent } from '../src/lib/rbac/audit.ts'

const user = (role: string, id: number | string = 1) => signedIn({ id, collection: 'users', role, status: 'active', permissionVersion: 0 })

test('retention: every category has a label; owner decisions for store/email/export are 7 years; nothing is deleted', () => {
  for (const c of AUDIT_CATEGORIES) assert.ok(RETENTION[c], c)
  assert.deepEqual(['payment', 'order', 'staff', 'role-config', 'inventory', 'catalog', 'content', 'auth', 'security', 'system'].map((c) => retentionOf(c as any)), ['8y', '8y', '7y', '7y', '7y', '2y', '2y', '1y', '1y', '90d'])
  assert.deepEqual(['store', 'email', 'export'].map((c) => retentionOf(c as any)), ['7y', '7y', '7y'])
})

test('severity and alert email: emergency/lockout/export are alerting; B03 alerts are not duplicated; text has no detail', () => {
  assert.equal(severityOf({ action: 'staff.login.emergency', outcome: 'success', category: 'security' }), 'critical')
  assert.equal(severityOf({ action: 'audit.export', outcome: 'success', category: 'export' }), 'warning')
  assert.equal(severityOf({ action: 'role-config.publish', outcome: 'success', category: 'role-config' }), 'warning')
  assert.equal(severityOf({ action: 'security.access.restricted', outcome: 'denied', category: 'security' }), 'warning')
  assert.equal(severityOf({ action: 'staff.login', outcome: 'success', category: 'auth' }), 'info')
  assert.equal(shouldEmail({ action: 'staff.login.emergency', outcome: 'success', category: 'security' }), false, 'Users.ts already emails this')
  assert.equal(shouldEmail({ action: 'staff.login.cooldown', outcome: 'denied', category: 'security' }), false)
  assert.equal(shouldEmail({ action: 'audit.export', outcome: 'success', category: 'export' }), true)
  assert.equal(shouldEmail({ action: 'staff.login', outcome: 'success', category: 'auth' }), false)
  const t = alertText('export')
  assert.ok(!/@|\d|password|token|secret/i.test(t), t)
})

test('scope: Super Admin all; others own events plus categories their permissions cover; shoppers/inactive none; network is SA only', () => {
  assert.equal(scopeFor(user('superAdmin')).kind, 'all')
  assert.equal(scopeFor(user('admin')).kind, 'all', 'legacy admin is a Super Admin')
  assert.equal(scopeFor(null).kind, 'none')
  assert.equal(scopeFor({ ...user('orderManager'), collection: 'customers' }).kind, 'none')
  assert.equal(scopeFor({ ...user('storeManager'), status: 'inactive' }).kind, 'none')
  const fm: any = scopeFor(user('financeManager', 7)); assert.deepEqual([fm.kind, fm.actorId, [...fm.categories].sort()], ['scoped', '7', ['order', 'payment']])
  const cm: any = scopeFor(user('contentManager', 9)); assert.deepEqual([...cm.categories].sort(), ['catalog', 'content', 'inventory'])
  const om: any = scopeFor(user('orderManager', 3)); assert.deepEqual([...om.categories].sort(), ['catalog', 'inventory', 'order'])
  assert.equal(om.categories.includes('payment'), false)
  assert.equal(scopeWhere(scopeFor(user('superAdmin'))), true)
  assert.equal(scopeWhere({ kind: 'none' }), false)
  assert.deepEqual(scopeWhere(om), { or: [{ actorId: { equals: '3' } }, { category: { in: om.categories } }] })
  // staff/security/export history is never visible to a scoped role, except their own events
  assert.equal(rowVisible(om, { actorId: '99', category: 'staff' }), false)
  assert.equal(rowVisible(om, { actorId: '99', category: 'security' }), false)
  assert.equal(rowVisible(om, { actorId: '3', category: 'security' }), true)
  assert.equal(rowVisible(om, { actorId: '99', category: 'order' }), true)
  assert.equal(rowVisible(om, { actorId: '99', category: 'payment' }), false)
  assert.equal(networkVisible(om), false); assert.equal(networkVisible(scopeFor(user('superAdmin'))), true)
})

test('restricted access is recorded for full-history and financial reads only', () => {
  assert.deepEqual(restrictedArea(scopeFor(user('superAdmin'))), { area: 'audit-log', recordType: 'system-history' })
  assert.deepEqual(restrictedArea(scopeFor(user('financeManager'))), { area: 'audit-log', recordType: 'financial-activity' })
  assert.equal(restrictedArea(scopeFor(user('contentManager'))), null)
  assert.equal(restrictedArea(scopeFor(user('financeManager')), ['order']), null)
})

test('filters: only validated values reach the query; scope always comes first', () => {
  const c = filterConditions({ category: 'payment', outcome: 'success', action: 'staff.create', actorId: 5, resourceType: 'staff', from: '2026-01-01', to: 'nonsense', severity: 'warning' } as any)
  assert.equal(c.length, 7)
  assert.deepEqual(filterConditions({ category: 'x" OR 1=1', outcome: 'maybe', action: 'a b', resourceType: 'Bad Type', resourceId: '../x', from: 'soon' } as any), [])
  assert.equal(buildWhere({ kind: 'none' }), null)
  const w: any = buildWhere(scopeFor(user('orderManager', 3)), { category: 'order' })
  assert.equal(w.and.length, 2); assert.ok(w.and[0].or)
})

test('canonicalise: B03 events are accepted (users->staff, category fixed, allowlist applied); unknown/invalid are refused', () => {
  const staff = user('superAdmin', 4)
  const ev = buildAuditEvent(staff, { category: 'staff', action: 'staff.create', resource: { type: 'users', id: 12 }, after: { email: 'a@b.org', role: 'orderManager', mode: 'invite' } })
  const c = canonicalizeEvent(ev)
  assert.deepEqual(c.resource, { type: 'staff', id: 12 })
  assert.deepEqual(c.after, { role: 'orderManager' }, 'email and mode are not on the allowlist and are dropped')
  const em = canonicalizeEvent(buildAuditEvent({ ...staff, isEmergency: true }, { category: 'auth', action: 'staff.login.emergency', resource: { type: 'users', id: 4 }, network: { ip: '203.0.113.9', userAgent: 'UA\u0000x' } }))
  assert.equal(em.category, 'security'); assert.equal(em.network?.ip, '203.0.113.9')
  const anonymous = canonicalizeEvent(buildAuditEvent({ id: 5, collection: 'users', role: 'x' }, { category: 'auth', action: 'staff.password.reset', resource: { type: 'users', id: 5 } }))
  assert.equal(anonymous.actor.kind, 'anonymous')
  assert.throws(() => canonicalizeEvent(buildAuditEvent(staff, { category: 'staff', action: 'staff.made.up' as any })), (e: any) => e.code === 'AUDIT_INVALID_EVENT')
  assert.throws(() => canonicalizeEvent({ ...ev, resource: { type: 'order', id: 1 } }), (e: any) => e.code === 'AUDIT_INVALID_EVENT')
  assert.throws(() => canonicalizeEvent({ ...ev, outcome: 'weird' as any }), (e: any) => e.code === 'AUDIT_INVALID_EVENT')
  const noNet = canonicalizeEvent(buildAuditEvent(staff, { category: 'staff', action: 'staff.create', resource: { type: 'users', id: 1 }, network: { ip: '203.0.113.9' } }))
  assert.equal(noNet.network, undefined, 'network kept only for security-relevant actions')
  const secretReason = canonicalizeEvent(buildAuditEvent(staff, { category: 'staff', action: 'staff.deactivate', resource: { type: 'users', id: 1 }, reason: 'left; key sk_live_' + 'a1B2c3D4e5F6g7H8i9J0k1L2' }))
  assert.ok(!/sk_live_/.test(secretReason.reason ?? ''), 'secrets in a reason are redacted before storage')
})

test('row mapping round-trips an event and hides network detail unless asked', () => {
  const ev = canonicalizeEvent(buildAuditEvent({ collection: 'anonymous' }, { category: 'security', action: 'security.lockout' as any, network: { ip: '203.0.113.9', userAgent: 'UA' } } as any), undefined as any)
  const row = eventToRow(ev); assert.equal(row.retentionClass, '1y'); assert.equal(row.severity, 'warning')
  assert.equal(rowToEvent({ ...row, at: ev.at }, { network: false }).network, undefined)
  assert.deepEqual(rowToEvent({ ...row, at: ev.at }, { network: true }).network, { ip: '203.0.113.9', userAgent: 'UA' })
  assert.equal(rowToEvent({ ...row, at: ev.at }).id, ev.id)
})

test('export filters: dates and categories are validated', () => {
  assert.deepEqual(parseExportFilters({ from: '2026-01-01', categories: ['payment', 'payment'] }), { ok: true, from: '2026-01-01T00:00:00.000Z', categories: ['payment'] })
  assert.equal(parseExportFilters({ from: 'nope' }).ok, false)
  assert.equal(parseExportFilters({ categories: ['payment', 'nope'] }).ok, false)
  assert.equal(parseExportFilters({ categories: 'payment' }).ok, false)
  assert.deepEqual(parseExportFilters(undefined), { ok: true })
})

test('private file links: 5 minutes, bound to person, file and collection; tampering and reuse elsewhere fail', () => {
  const l = { userId: 4, collection: 'payment-proofs', id: 9 }; const now = 1_000_000
  const { exp, sig } = signFileLink('k', l, now)
  assert.equal(verifyFileLink('k', l, exp, sig, now + 1000), true)
  assert.equal(verifyFileLink('k', l, exp, sig, now + 5 * 60_000 + 1), false, 'expired')
  assert.equal(verifyFileLink('k', { ...l, userId: 5 }, exp, sig, now + 1000), false, 'another person')
  assert.equal(verifyFileLink('k', { ...l, id: 10 }, exp, sig, now + 1000), false, 'another file')
  assert.equal(verifyFileLink('other', l, exp, sig, now + 1000), false)
  assert.equal(verifyFileLink('k', l, exp + 3_600_000, sig, now + 1000), false, 'a longer expiry cannot be forged')
  assert.equal(verifyFileLink('k', l, exp, 'x', now), false)
  assert.equal(canOpenPrivateFile(user('financeManager'), 'payment-proofs'), true)
  assert.equal(canOpenPrivateFile(user('storeManager'), 'payment-proofs'), true)
  for (const r of ['orderManager', 'contentManager']) assert.equal(canOpenPrivateFile(user(r), 'payment-proofs'), false, r)
  assert.equal(canOpenPrivateFile(user('superAdmin'), 'media'), false, 'ordinary media is not a private collection')
  assert.equal(canOpenPrivateFile({ ...user('superAdmin'), collection: 'customers' }, 'payment-proofs'), false)
})
