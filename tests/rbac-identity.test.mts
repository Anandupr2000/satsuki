// B02: staff/shopper identity isolation against the real Payload config, Users protections, role migration.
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
const mkStaff = (role: string, extra: Record<string, any> = {}) =>
  p.create({ collection: 'users', data: { email: `staff${++n}@example.org`, password: 'Passw0rd!staff', role, ...extra } as any })
const asUser = (u: any) => ({ ...u, collection: 'users' })
const mkShopper = (email = `shopper${++n}@example.org`) =>
  p.create({ collection: 'customers', data: { email, password: 'Passw0rd!shop', emailVerified: true } })

test('a new staff account must be given a role on purpose; there is no default', async () => {
  await assert.rejects(p.create({ collection: 'users', data: { email: 'norole@example.org', password: 'Passw0rd!norole' } as any }))
  const sa: any = await mkStaff('superAdmin')
  assert.equal(sa.status, 'active')
  assert.equal(sa.isEmergency, false)
})

test('a shopper can never be staff, whatever their data says', async () => {
  const s: any = await mkShopper()
  const fake = { ...s, collection: 'customers', role: 'superAdmin' }
  assert.equal(isStaffUser(fake), false)
  assert.equal(isAdminUser(fake), false)
  // Through the real access rules, against collections that really contain rows (so "empty" means denied, not "nothing there").
  await p.create({ collection: 'subscribers', data: { email: 'sub@example.org' } as any })
  await mkStaff('superAdmin')
  for (const collection of ['subscribers', 'users'] as const) {
    assert.ok(((await p.find({ collection })) as any).docs.length > 0, collection + ' has rows')
    const r: any = await p.find({ collection, user: fake, overrideAccess: false }).catch(() => null)
    assert.ok(r === null || r.docs.length === 0, collection + ' must not answer a shopper')
  }
})

test('inactive staff lose access at once, even with a valid session user object', async () => {
  const sm: any = await mkStaff('storeManager')
  assert.equal(isStaffUser(asUser(sm)), true)
  const off: any = await p.update({ collection: 'users', id: sm.id, data: { status: 'inactive' } as any })
  assert.equal(isStaffUser(asUser(off)), false)
  const denied: any = await p.find({ collection: 'subscribers', user: asUser(off), overrideAccess: false }).catch(() => null)
  assert.ok(denied === null || denied.docs.length === 0, 'inactive staff must not read staff-only data')
  await p.create({ collection: 'subscribers', data: { email: 'inactive-check@example.org' } as any })
  const live: any = await p.find({ collection: 'subscribers', user: asUser(await mkStaff('storeManager')), overrideAccess: false })
  assert.ok(live.docs.length > 0, 'active staff still read')
})

test('legacy accounts keep working: admin is Super Admin and finance stays staff', async () => {
  const a: any = await mkStaff('admin'); const f: any = await mkStaff('finance')
  assert.equal(isAdminUser(asUser(a)), true)
  assert.equal(isAdminUser(asUser(f)), false)
  assert.equal(isStaffUser(asUser(f)), true)
})

test('only a Super Admin can change roles or status; staff cannot grant themselves anything', async () => {
  const sa: any = await mkStaff('superAdmin'); const fm: any = await mkStaff('financeManager'); const om: any = await mkStaff('orderManager')
  // Field-level protection silently drops the change for non-admins.
  await p.update({ collection: 'users', id: fm.id, data: { role: 'superAdmin', status: 'active', name: 'Own name' } as any, user: asUser(fm), overrideAccess: false })
  const after: any = await p.findByID({ collection: 'users', id: fm.id })
  assert.equal(after.role, 'financeManager'); assert.equal(after.name, 'Own name')
  // A non-admin cannot edit someone else at all.
  await assert.rejects(p.update({ collection: 'users', id: om.id, data: { name: 'x' } as any, user: asUser(fm), overrideAccess: false }))
  // Super Admin can.
  await p.update({ collection: 'users', id: om.id, data: { role: 'storeManager' } as any, user: asUser(sa), overrideAccess: false })
  assert.equal(((await p.findByID({ collection: 'users', id: om.id })) as any).role, 'storeManager')
})

test('nobody can demote, deactivate or delete themselves', async () => {
  const sa: any = await mkStaff('superAdmin'); const other: any = await mkStaff('superAdmin')
  await assert.rejects(p.update({ collection: 'users', id: sa.id, data: { role: 'contentManager' } as any, user: asUser(sa), overrideAccess: false }), /cannot change your own/)
  await assert.rejects(p.update({ collection: 'users', id: sa.id, data: { status: 'inactive' } as any, user: asUser(sa), overrideAccess: false }), /cannot change your own/)
  await assert.rejects(p.delete({ collection: 'users', id: sa.id, user: asUser(sa), overrideAccess: false }), /cannot delete your own/)
  assert.equal(((await p.findByID({ collection: 'users', id: sa.id })) as any).role, 'superAdmin')
  // Another Super Admin may do it (last-active-Super-Admin protection arrives with the staff lifecycle, B03).
  await p.update({ collection: 'users', id: sa.id, data: { status: 'inactive' } as any, user: asUser(other), overrideAccess: false })
})

test('the protected emergency designation cannot be created, moved or removed from the CMS, and the account cannot be weakened', async () => {
  await assert.rejects(mkStaff('superAdmin', { isEmergency: true }), /cannot be created here/)
  const em: any = await p.create({ collection: 'users', context: { trustedProvisioning: true }, data: { email: 'emergency@example.org', password: 'Passw0rd!emerg', role: 'superAdmin', isEmergency: true } as any })
  assert.equal(em.isEmergency, true)
  const sa: any = await mkStaff('superAdmin')
  await assert.rejects(p.update({ collection: 'users', id: em.id, data: { status: 'inactive' } as any, user: asUser(sa), overrideAccess: false }), /protected/)
  await assert.rejects(p.update({ collection: 'users', id: em.id, data: { role: 'storeManager' } as any, user: asUser(sa), overrideAccess: false }), /protected/)
  await p.update({ collection: 'users', id: em.id, data: { isEmergency: false } as any, user: asUser(sa), overrideAccess: false }) // field access drops it
  assert.equal(((await p.findByID({ collection: 'users', id: em.id })) as any).isEmergency, true)
  await assert.rejects(p.update({ collection: 'users', id: em.id, data: { isEmergency: false } as any }), /cannot be changed here/)
})

test('permissionVersion cannot be changed through the API by anyone', async () => {
  const sa: any = await mkStaff('superAdmin'); const target: any = await mkStaff('orderManager')
  await p.update({ collection: 'users', id: target.id, data: { permissionVersion: 99 } as any, user: asUser(sa), overrideAccess: false })
  assert.equal(((await p.findByID({ collection: 'users', id: target.id })) as any).permissionVersion, 0)
})

test('role migration: dry run changes nothing, conflicts block, only verified admins move, shoppers untouched, idempotent', async () => {
  const a: any = await mkStaff('admin'); const f: any = await mkStaff('finance'); const done: any = await mkStaff('orderManager')
  const clash: any = await mkStaff('admin', { email: 'both@example.org' })
  const shopper: any = await mkShopper('both@example.org')

  let plan = await planStaffRoleMigration(p)
  assert.ok(plan.conflicts.some((c) => c.email === 'both@example.org' && /also belongs to a shopper/.test(c.problem)))
  assert.ok(!plan.moves.some((m) => m.email === 'both@example.org'), 'conflicting account is not moved')
  assert.ok(plan.moves.some((m) => m.id === a.id && m.to === 'superAdmin') && plan.moves.some((m) => m.id === f.id && m.to === 'financeManager'))
  assert.ok(plan.alreadyMigrated >= 1)
  assert.equal(((await p.findByID({ collection: 'users', id: a.id })) as any).role, 'admin', 'dry run wrote nothing')

  assert.match(JSON.stringify(await applyStaffRoleMigration(p, { backupVerified: false })), /backup/)
  const refused: any = await applyStaffRoleMigration(p, { backupVerified: true })
  assert.ok(refused.refused && refused.conflicts.length, 'refuses while a conflict exists')
  assert.equal(((await p.findByID({ collection: 'users', id: a.id })) as any).role, 'admin')

  // Owner resolves the clash (removes the shopper record), then it runs.
  await p.delete({ collection: 'customers', id: shopper.id })
  const res: any = await applyStaffRoleMigration(p, { backupVerified: true })
  assert.ok(res.applied >= 3)
  const roles = async (id: any) => ((await p.findByID({ collection: 'users', id })) as any).role
  assert.equal(await roles(a.id), 'superAdmin'); assert.equal(await roles(f.id), 'financeManager')
  assert.equal(await roles(clash.id), 'superAdmin'); assert.equal(await roles(done.id), 'orderManager')
  // Credentials and ids survive, and a second run is a no-op.
  assert.ok((await p.login({ collection: 'users', data: { email: a.email, password: 'Passw0rd!staff' } })).token)
  plan = await planStaffRoleMigration(p)
  assert.deepEqual(plan.moves, [])
  assert.deepEqual((await applyStaffRoleMigration(p, { backupVerified: true }) as any).applied, 0)
})
