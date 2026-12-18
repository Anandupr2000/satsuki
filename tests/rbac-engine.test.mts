// B02: permission registry, deny-by-default engine, configuration validation and the audit contract. No database.
// Run: node --import tsx --test tests/rbac-engine.test.mts
import { signedIn } from './helpers/roleConfig.mts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ACTIVE_PERMISSION_IDS, CONFIGURABLE_ROLES, DEFAULT_GRANTS, PERMISSIONS, PERMISSION_BY_ID, ROLES, validateRegistry } from '../src/lib/rbac/registry.ts'
import { can, canAny, decide, effectiveGrants, permissionSummary, validateGrants, assertCan } from '../src/lib/rbac/engine.ts'
import { resolveRole, staffIdentity } from '../src/lib/rbac/identity.ts'
import { MemoryAuditSink, buildAuditEvent, csvCell, csvRow, installAuditSink, recordAudit, requireReason, sanitize } from '../src/lib/rbac/audit.ts'

const staff = (role: string, extra: Record<string, unknown> = {}) => signedIn({ id: 1, collection: 'users', role, ...extra })

test('registry is consistent: unique IDs, defaults inside ceilings, dependencies satisfiable', () => {
  assert.deepEqual(validateRegistry(), [])
  assert.deepEqual([...ROLES], ['superAdmin', 'storeManager', 'financeManager', 'orderManager', 'contentManager'])
  assert.equal(new Set(PERMISSIONS.map((p) => p.id)).size, PERMISSIONS.length)
})

test('Super Admin holds every active permission and nothing reserved; permissions are fixed', () => {
  const sa = staff('superAdmin')
  for (const id of ACTIVE_PERMISSION_IDS) assert.equal(can(sa, id), true, id)
  for (const p of PERMISSIONS.filter((p) => p.status === 'reserved')) assert.equal(can(sa, p.id), false, p.id + ' is reserved')
  assert.equal(decide(sa, 'store.availability.set').allowed, false)
  assert.deepEqual(validateGrants({ superAdmin: ['profile.edit'] }).map((p) => p.problem), ['Super Admin permissions are fixed and cannot be configured'])
})

test('deny by default: visitors, shoppers, unknown and reserved IDs', () => {
  for (const who of [null, undefined, {}, { id: 1, collection: 'customers', role: 'superAdmin' }, { id: 1, role: 'superAdmin' }])
    assert.equal(can(who, 'orders.read'), false)
  assert.deepEqual(decide(staff('superAdmin'), 'nope.nothing'), { allowed: false, reason: 'unknown-permission' })
  assert.deepEqual(decide(staff('storeManager'), 'refunds.execute'), { allowed: false, reason: 'reserved-permission' })
  assert.deepEqual(decide({ id: 1, collection: 'customers' }, 'orders.read'), { allowed: false, reason: 'not-staff' })
})

test('identity: inactive and role-less staff have no authority; a missing role is NOT admin', () => {
  assert.equal(can(staff('superAdmin', { status: 'inactive' }), 'orders.read'), false)
  assert.deepEqual(decide(staff('superAdmin', { status: 'inactive' }), 'orders.read'), { allowed: false, reason: 'inactive-or-no-role' })
  for (const role of [undefined, null, '', 'root', 'Admin', 42 as any]) assert.equal(can(staff(role as any), 'orders.read'), false, String(role))
  assert.equal(staffIdentity({ id: 1, collection: 'users', role: undefined }), null)
  assert.equal(can(staff('storeManager', { status: 'active' }), 'orders.read'), true)
  assert.equal(can(staff('storeManager'), 'orders.read'), true, 'accounts from before RBAC have no status and count as active')
})

test('legacy roles map one to one and nothing else maps', () => {
  assert.equal(resolveRole('admin'), 'superAdmin')
  assert.equal(resolveRole('finance'), 'financeManager')
  assert.equal(resolveRole('superAdmin'), 'superAdmin')
  assert.equal(resolveRole('owner'), null)
  assert.equal(can(staff('admin'), 'staff.manage'), true)
  assert.equal(can(staff('finance'), 'payments.confirmManual'), true)
  assert.equal(can(staff('finance'), 'catalog.edit.commercial'), false)
})

test('defaults follow the approved matrix (spot checks of allowed and denied)', () => {
  const sm = staff('storeManager'), fm = staff('financeManager'), om = staff('orderManager'), cm = staff('contentManager')
  // Store Manager
  assert.ok(can(sm, 'catalog.publish.new') && can(sm, 'inventory.adjust') && can(sm, 'payments.read'))
  assert.ok(!can(sm, 'payments.confirmManual') && !can(sm, 'staff.manage') && !can(sm, 'email.transport.manage') && !can(sm, 'audit.read.system'))
  // Finance Manager: orders and payments, nothing on catalogue, stock, fulfilment
  assert.ok(can(fm, 'payments.confirmManual') && can(fm, 'orders.read') && can(fm, 'orders.cancelReview.financial'))
  for (const id of ['catalog.read', 'inventory.read', 'inventory.adjust', 'orders.process', 'orders.dispatch', 'catalog.edit.commercial', 'customers.edit', 'audit.read.system'])
    assert.equal(can(fm, id), false, 'finance must not: ' + id)
  // Order Manager: dispatch yes, money/catalogue edits no
  assert.ok(can(om, 'orders.dispatch') && can(om, 'orders.cancel.unpaid') && can(om, 'catalog.read') && can(om, 'inventory.read'))
  for (const id of ['payments.read', 'payments.confirmManual', 'inventory.adjust', 'catalog.edit.commercial', 'content.site.edit', 'staff.read'])
    assert.equal(can(om, id), false, 'order manager must not: ' + id)
  // Content Manager: descriptive only; no orders, customers, finance, staff
  assert.ok(can(cm, 'catalog.draft') && can(cm, 'catalog.publish.descriptive') && can(cm, 'media.upload') && can(cm, 'email.templates.edit'))
  for (const id of ['catalog.publish.new', 'catalog.edit.commercial', 'catalog.archive', 'orders.read', 'customers.read', 'payments.read', 'subscribers.manage', 'inventory.adjust'])
    assert.equal(can(cm, id), false, 'content manager must not: ' + id)
  // Everyone keeps profile and own-permission views
  for (const r of ROLES) assert.ok(can(staff(r), 'profile.edit') && can(staff(r), 'permissions.viewOwn'))
})

test('no non-Super-Admin default reaches an Administration-only permission, and no role has secret or audit-system access', () => {
  for (const role of CONFIGURABLE_ROLES) {
    for (const id of effectiveGrants(role)) {
      const d = PERMISSION_BY_ID.get(id)!
      assert.ok(d.ceiling.includes(role), `${role} holds ${id} above its ceiling`)
    }
    for (const id of ['staff.manage', 'roles.publish', 'audit.export', 'audit.read.system', 'email.transport.manage', 'email.transport.test', 'payments.settings.manage'])
      assert.equal(effectiveGrants(role).has(id), false, `${role} must not hold ${id}`)
  }
})

test('configuration: unknown, reserved, over-ceiling and missing-dependency grants are rejected', () => {
  assert.deepEqual(validateGrants({ storeManager: [...DEFAULT_GRANTS.storeManager] }), [])
  const bad = validateGrants({
    contentManager: ['profile.edit', 'catalog.publish.new', 'made.up', 'refunds.request', 'catalog.draft'], // above ceiling, unknown, reserved, missing catalog.read
    nobody: ['profile.edit'],
  })
  const text = bad.map((b) => `${b.role}:${b.id ?? ''}:${b.problem}`).join('|')
  assert.match(text, /contentManager:catalog.publish.new:exceeds the ceiling/)
  assert.match(text, /contentManager:made.up:unknown permission/)
  assert.match(text, /contentManager:refunds.request:reserved permission/)
  assert.match(text, /contentManager:catalog.draft:requires catalog.read/)
  assert.match(text, /nobody::unknown role/)
  assert.deepEqual(validateGrants({ orderManager: ['orders.read', 'orders.read'] }).map((p) => p.problem), ['duplicate permission in list'])
})

test('a stored grant that is above its ceiling or lacks a dependency never takes effect', () => {
  const grants = { financeManager: ['orders.read', 'payments.read', 'catalog.edit.commercial', 'orders.dispatch', 'payments.confirmManual'] }
  const held = effectiveGrants('financeManager', { grants })
  assert.ok(held.has('payments.confirmManual'))
  assert.ok(!held.has('catalog.edit.commercial'))
  assert.ok(!held.has('orders.dispatch'))
  // Removing a dependency drops everything built on it.
  const trimmed = effectiveGrants('financeManager', { grants: { financeManager: ['payments.confirmManual', 'payments.read'] } })
  assert.equal(trimmed.has('payments.confirmManual'), false, 'needs orders.read')
  assert.equal(can(staff('financeManager'), 'payments.confirmManual', { grants: { financeManager: [] } }), false)
})

test('a stale permission version loses authority; assertCan throws a generic 403', () => {
  const s = staff('storeManager', { permissionVersion: 3 })
  assert.equal(can(s, 'orders.read', { publishedVersion: 3 }), true)
  assert.deepEqual(decide(s, 'orders.read', { publishedVersion: 4 }), { allowed: false, reason: 'stale-permission-version' })
  assert.throws(() => assertCan(staff('contentManager'), 'orders.read'), (e: any) => e.status === 403 && e.code === 'FORBIDDEN' && !/content|role|ceiling/i.test(e.message))
  assert.equal(assertCan(staff('orderManager'), 'orders.read').role, 'orderManager')
  assert.ok(canAny(staff('contentManager'), ['orders.read', 'media.upload']))
})

test('permission summary lists only held, active permissions, grouped', () => {
  const s: any = permissionSummary(staff('financeManager'))
  assert.equal(s.role, 'financeManager')
  const ids = Object.values(s.groups).flat().map((x: any) => x.id)
  assert.ok(ids.includes('payments.confirmManual') && !ids.includes('inventory.adjust'))
  assert.equal(permissionSummary({ id: 1, collection: 'customers' }), null)
})

// ---------------- audit contract ----------------
test('audit events carry an immutable actor snapshot, UTC time, correlation id and sanitised data', () => {
  const at = new Date('2026-12-09T05:06:07.000Z')
  const e = buildAuditEvent(staff('storeManager', { name: 'Anil', permissionVersion: 2 }), {
    category: 'inventory', action: 'inventory.adjust', reason: 'Recount after damage', resource: { type: 'products', id: 7 },
    before: { stock: 5, password: 'p', nested: { apiKey: 'k', ok: 1 } }, after: { stock: 3, token: 'abc' }, now: at,
  })
  assert.equal(e.at, '2026-12-09T05:06:07.000Z')
  assert.deepEqual([e.actor.kind, e.actor.role, e.actor.name, e.actor.permissionVersion], ['staff', 'storeManager', 'Anil', 2])
  assert.match(e.correlationId, /^[0-9a-f-]{36}$/)
  assert.deepEqual(e.before, { stock: 5, password: '[redacted]', nested: { apiKey: '[redacted]', ok: 1 } })
  assert.deepEqual(e.after, { stock: 3, token: '[redacted]' })
  assert.equal(buildAuditEvent(null, { category: 'system', action: 'job.run' }).actor.kind, 'system')
  assert.equal(buildAuditEvent({ id: 5, collection: 'customers' }, { category: 'auth', action: 'login' }).actor.kind, 'anonymous')
})

test('mandatory reasons are enforced and trimmed; ordinary actions may omit them', () => {
  for (const a of ['staff.deactivate', 'payment.manualConfirm', 'inventory.adjust', 'audit.export', 'store.availability.set'])
    assert.throws(() => requireReason(a, '  '), (e: any) => e.code === 'REASON_REQUIRED', a)
  assert.throws(() => requireReason('inventory.adjust', 'x'), (e: any) => e.code === 'REASON_REQUIRED')
  assert.equal(requireReason('inventory.adjust', '  Recount  '), 'Recount')
  assert.equal(requireReason('profile.update', undefined), undefined)
})

test('sanitize redacts secrets by key name, truncates, limits depth and never throws on odd values', () => {
  const out: any = sanitize({ Authorization: 'Bearer x', passwordHash: 'h', stripeSecret: 's', note: 'a'.repeat(900), list: Array(150).fill(1), date: new Date(0), fn: () => 1 })
  assert.equal(out.Authorization, '[redacted]'); assert.equal(out.passwordHash, '[redacted]'); assert.equal(out.stripeSecret, '[redacted]')
  assert.ok(out.note.endsWith('…[truncated]') && out.note.length < 600)
  assert.equal(out.list.length, 100); assert.equal(out.date, '1970-01-01T00:00:00.000Z'); assert.equal(out.fn, '[unsupported]')
  let deep: any = { v: 1 }; for (let i = 0; i < 20; i++) deep = { a: deep }
  assert.ok(JSON.stringify(sanitize(deep)).includes('[depth limit]'))
})

test('auditing fails closed without a sink, and the sink is append-only', async () => {
  installAuditSink(null)
  await assert.rejects(recordAudit(staff('superAdmin'), { category: 'staff', action: 'staff.deactivate', reason: 'Left the company' }), (e: any) => e.code === 'AUDIT_UNAVAILABLE')
  const sink = new MemoryAuditSink(); installAuditSink(sink)
  const ev = await recordAudit(staff('superAdmin'), { category: 'staff', action: 'staff.deactivate', reason: 'Left the company' })
  assert.equal(sink.list().length, 1)
  assert.throws(() => { (sink.list()[0] as any).action = 'tampered' }, TypeError)
  assert.equal(sink.list()[0].action, 'staff.deactivate')
  assert.equal((sink as any).update, undefined); assert.equal((sink as any).delete, undefined)
  await assert.rejects(recordAudit(staff('superAdmin'), { category: 'staff', action: 'staff.deactivate' }), (e: any) => e.code === 'REASON_REQUIRED')
  assert.equal(sink.list().length, 1, 'a rejected event is not stored')
  assert.ok(ev.id); installAuditSink(null)
})

test('CSV export cells cannot run as spreadsheet formulas', () => {
  for (const evil of ['=HYPERLINK("http://x")', '+1+1', '-2+3', '@SUM(A1)', '\t=1', '\r=1']) assert.ok(csvCell(evil).replace(/^"/, '').startsWith("'"), JSON.stringify(evil))
  assert.equal(csvCell('plain'), 'plain')
  assert.equal(csvCell('a,b'), '"a,b"')
  assert.equal(csvRow(['x', '=1', 'he said "hi"']), `x,'=1,"he said ""hi"""`)
})
