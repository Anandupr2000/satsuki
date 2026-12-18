// B02/B03: staff/shopper identity isolation against the real Payload config, Users protections, role migration.
// Run: node --import tsx --test tests/rbac-identity.test.mts
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { startHarness } from './helpers/harness.mts'

const h = await startHarness()
const { p } = h
const { planStaffRoleMigration, applyStaffRoleMigration } = await import('../src/lib/rbac/migrate.ts')
const { isStaffUser, isAdminUser } = await import('../src/lib/access.ts')
after(h.stop)

let n = 0
const SVC = { staffService: true, generatedSecret: true }
const mkStaff = (role: string, extra: Record<string, any> = {}) =>
  p.create({ collection: 'users', context: SVC, data: { email: `staff${++n}@example.org`, password: 'Tq7#vLm9-Xe2!ok', role, ...extra } as any })
const asUser = (u: any) => ({ ...u, collection: 'users' })
const mkShopper = (email = `shopper${++n}@example.org`) =>
  p.create({ collection: 'customers', data: { email, password: 'Tq7#vLm9-Xe2!shop', emailVerified: true } })
const stored = async (id: any) => (await p.findByID({ collection: 'users', id, depth: 0 })) as any

test('the very first account becomes the Super Administrator; after that, staff cannot be created outside the staff service', async () => {
  const first: any = await p.create({ collection: 'users', data: { email: 'first@example.org', password: 'Tq7#vLm9-Xe2!zz', role: 'contentManager' } as any })
  assert.equal(first.role, 'superAdmin', 'first-time setup always produces a Super Administrator')
  assert.equal(first.status, 'active')
  await assert.rejects(p.create({ collection: 'users', data: { email: 'second@example.org', password: 'Tq7#vLm9-Xe2!zz2', role: 'superAdmin' } as any }), /staff invitation screen/)
  await assert.rejects(p.create({ collection: 'users', context: SVC, data: { email: 'norole@example.org', password: 'Tq7#vLm9-Xe2!norole' } as any }), 'a role must be given on purpose')
  const sa: any = await mkStaff('superAdmin')
  assert.deepEqual([sa.status, sa.isEmergency, sa.onboardingState], ['active', false, 'complete'])
})

test('a shopper can never be staff, whatever their data says', async () => {
  const s: any = await mkShopper()
  const fake = { ...s, collection: 'customers', role: 'superAdmin' }
  assert.equal(isStaffUser(fake), false)
  assert.equal(isAdminUser(fake), false)
  await p.create({ collection: 'subscribers', data: { email: 'sub@example.org' } as any })
  for (const collection of ['subscribers', 'users'] as const) {
    assert.ok(((await p.find({ collection })) as any).docs.length > 0, collection + ' has rows')
    const r: any = await p.find({ collection, user: fake, overrideAccess: false }).catch(() => null)
    assert.ok(r === null || r.docs.length === 0, collection + ' must not answer a shopper')
  }
})

test('inactive staff, and staff who still must set or replace a password, have no authority', async () => {
  const sm: any = await mkStaff('storeManager')
  assert.equal(isStaffUser(asUser(sm)), true)
  for (const patch of [{ status: 'inactive' }, { onboardingState: 'pending' }, { mustChangePassword: true }]) {
    const off: any = await p.update({ collection: 'users', id: sm.id, context: SVC, data: patch as any })
    assert.equal(isStaffUser(asUser(off)), false, JSON.stringify(patch))
    const denied: any = await p.find({ collection: 'subscribers', user: asUser(off), overrideAccess: false }).catch(() => null)
    assert.ok(denied === null || denied.docs.length === 0)
    await p.update({ collection: 'users', id: sm.id, context: SVC, data: { status: 'active', onboardingState: 'complete', mustChangePassword: false } as any })
  }
  assert.equal(isStaffUser(asUser(await stored(sm.id))), true)
})

test('legacy accounts keep working: admin is Super Admin and finance stays staff', async () => {
  const a: any = await mkStaff('admin'); const f: any = await mkStaff('finance')
  assert.equal(isAdminUser(asUser(a)), true)
  assert.equal(isAdminUser(asUser(f)), false)
  assert.equal(isStaffUser(asUser(f)), true)
})

test('role, status, designation, permission version and history cannot be changed by anyone through the API or admin form', async () => {
  const sa: any = await mkStaff('superAdmin'); const fm: any = await mkStaff('financeManager'); const om: any = await mkStaff('orderManager')
  const attempt = { role: 'superAdmin', status: 'inactive', permissionVersion: 99, designation: 'CEO', isEmergency: true, mustChangePassword: true, roleHistory: [{ role: 'x' }] }
  for (const who of [fm, sa]) {
    for (const overrideAccess of [false, true]) {
      await p.update({ collection: 'users', id: fm.id, data: attempt as any, user: asUser(who), overrideAccess })
    }
  }
  const row = await stored(fm.id)
  assert.deepEqual([row.role, row.status, row.permissionVersion, row.isEmergency, row.mustChangePassword, row.designation ?? null], ['financeManager', 'active', 0, false, false, null])
  assert.ok(!row.roleHistory?.some((r: any) => r.role === 'x'))
  // Own name is editable; someone else's is not (even by a Super Admin through this form).
  await p.update({ collection: 'users', id: fm.id, data: { name: 'My own name' } as any, user: asUser(fm), overrideAccess: false })
  assert.equal((await stored(fm.id)).name, 'My own name')
  await assert.rejects(p.update({ collection: 'users', id: om.id, data: { name: 'x' } as any, user: asUser(fm), overrideAccess: false }))
})

test('email addresses of staff cannot be changed by anyone, including through the staff service', async () => {
  const sa: any = await mkStaff('superAdmin'); const target: any = await mkStaff('orderManager')
  await assert.rejects(p.update({ collection: 'users', id: target.id, data: { email: 'new@example.org' } as any, user: asUser(target), overrideAccess: false }), /needs approval from another Super Administrator/)
  await assert.rejects(p.update({ collection: 'users', id: target.id, data: { email: 'new@example.org' } as any, user: asUser(sa), overrideAccess: false }), /needs approval from another Super Administrator/)
  await assert.rejects(p.update({ collection: 'users', id: target.id, context: SVC, data: { email: 'new@example.org' } as any }), /needs approval from another Super Administrator/)
  await p.update({ collection: 'users', id: target.id, data: { name: 'Same email ok', email: target.email.toUpperCase() } as any, user: asUser(target), overrideAccess: false })
})

test('staff accounts are never deleted, not even by a Super Administrator or the owner of the account', async () => {
  const sa: any = await mkStaff('superAdmin'); const other: any = await mkStaff('orderManager')
  await assert.rejects(p.delete({ collection: 'users', id: other.id, user: asUser(sa), overrideAccess: false }))
  await assert.rejects(p.delete({ collection: 'users', id: sa.id, user: asUser(sa), overrideAccess: false }))
  assert.ok(await stored(other.id))
})

test('the emergency designation can only be set by trusted provisioning and cannot be removed', async () => {
  await assert.rejects(mkStaff('superAdmin', { isEmergency: true }), /cannot be created here/)
  const em: any = await p.create({ collection: 'users', context: { ...SVC, trustedProvisioning: true }, data: { email: 'emergency@example.org', password: 'Tq7#vLm9-Xe2!emerg', role: 'superAdmin', isEmergency: true } as any })
  assert.equal(em.isEmergency, true)
  await p.update({ collection: 'users', id: em.id, data: { isEmergency: false, status: 'inactive' } as any })
  const row = await stored(em.id)
  assert.deepEqual([row.isEmergency, row.status], [true, 'active'])
})

test('role migration: dry run changes nothing, conflicts block, only verified admins move, shoppers untouched, idempotent', async () => {
  const a: any = await mkStaff('admin'); const f: any = await mkStaff('finance'); const done: any = await mkStaff('orderManager')
  const clash: any = await mkStaff('admin', { email: 'both@example.org' })
  const shopper: any = await mkShopper('both@example.org')

  let plan = await planStaffRoleMigration(p)
  assert.ok(plan.conflicts.some((c) => c.email === 'both@example.org' && /also belongs to a shopper/.test(c.problem)))
  assert.ok(!plan.moves.some((m) => m.email === 'both@example.org'), 'conflicting account is not moved')
  assert.ok(plan.moves.some((m) => m.id === a.id && m.to === 'superAdmin') && plan.moves.some((m) => m.id === f.id && m.to === 'financeManager'))
  assert.equal((await stored(a.id)).role, 'admin', 'dry run wrote nothing')

  assert.match(JSON.stringify(await applyStaffRoleMigration(p, { backupVerified: false })), /backup/)
  const refused: any = await applyStaffRoleMigration(p, { backupVerified: true })
  assert.ok(refused.refused && refused.conflicts.length, 'refuses while a conflict exists')
  assert.equal((await stored(a.id)).role, 'admin')

  await p.delete({ collection: 'customers', id: shopper.id })
  const res: any = await applyStaffRoleMigration(p, { backupVerified: true })
  assert.ok(res.applied >= 3)
  assert.equal((await stored(a.id)).role, 'superAdmin'); assert.equal((await stored(f.id)).role, 'financeManager')
  assert.equal((await stored(clash.id)).role, 'superAdmin'); assert.equal((await stored(done.id)).role, 'orderManager')
  assert.ok((await p.login({ collection: 'users', data: { email: a.email, password: 'Tq7#vLm9-Xe2!ok' } })).token)
  plan = await planStaffRoleMigration(p)
  assert.deepEqual(plan.moves, [])
  assert.deepEqual((await applyStaffRoleMigration(p, { backupVerified: true }) as any).applied, 0)
})
