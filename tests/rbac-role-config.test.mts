// B05: role editor service, endpoints, session invalidation and the staff JWT fallback.
// Run: node --import tsx --test tests/rbac-role-config.test.mts
// SQLite, one process. PostgreSQL and two-process races are NOT covered here.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { handleEndpoints } from 'payload'
import { startHarness } from './helpers/harness.mts'
import { signedIn } from './helpers/roleConfig.mts'

const h = await startHarness()
const { p } = h
const R = await import('../src/lib/rbac/roleConfig.ts')
const { currentRoleConfig, withRoleConfig } = await import('../src/lib/rbac/roleConfigRead.ts')
const { installAuditStore } = await import('../src/lib/rbac/audit-store/install.ts')
const { can, permissionSummary } = await import('../src/lib/rbac/engine.ts')
const { DEFAULT_GRANTS } = await import('../src/lib/rbac/registry.ts')
await installAuditStore(p)
after(async () => { await h.stop() })

const PASS = 'Tq7#vLm9-Xe2!ok'
let n = 0
const mk = async (role: string) => signedIn({ ...(await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: `rc${++n}@example.org`, password: PASS, role, name: `Person ${n}` } as any })), collection: 'users' }) as any
const sa = await mk('superAdmin'), sm = await mk('storeManager'), om = await mk('orderManager'), fm = await mk('financeManager')
const sql = (q: string) => ((p.db as any).pool ? (p.db as any).pool.query(q) : (p.db as any).client.execute(q))
const without = (role: keyof typeof DEFAULT_GRANTS, ...ids: string[]) => DEFAULT_GRANTS[role].filter((x) => !ids.includes(x))
const state = (role: string) => R.roleState(p, sa, role)
const draft = async (role: string, grants: string[]) => { const s = await state(role); return R.saveDraft(p, sa, { role, grants, baseVersion: s.live.version, revision: s.revision }) }
const publish = async (role: string, reason = 'Trim access for audit') => { const s = await state(role); return R.publishDraft(p, sa, { role, baseVersion: s.live.version, revision: s.revision, reason }) }
const code = (c: string) => (e: any) => e.code === c
const count = async (collection: string) => (await p.count({ collection: collection as any, overrideAccess: true })).totalDocs

const call = (path: string, init: RequestInit = {}) => handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api' + path, init) })
const login = async (u: any) => {
  const r = await call('/users/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: u.email, password: PASS }) })
  assert.equal(r.status, 200)
  return (r.headers.get('set-cookie') ?? '').split(';')[0]
}
const me = async (cookie: string) => (await (await call('/users/me', { headers: { cookie } })).json()).user

test('version 0 is the code defaults', async () => {
  const c = await currentRoleConfig(p, 'storeManager')
  assert.equal(c.version, 0); assert.deepEqual(c.grants, DEFAULT_GRANTS.storeManager)
})

test('only Super Admin can read, draft or publish; only configurable roles', async () => {
  for (const u of [sm, om, fm, null]) {
    await assert.rejects(R.roleState(p, u, 'storeManager'), code('FORBIDDEN'))
    await assert.rejects(R.saveDraft(p, u, { role: 'storeManager', grants: [], baseVersion: 0, revision: 0 }), code('FORBIDDEN'))
    await assert.rejects(R.publishDraft(p, u, { role: 'storeManager', baseVersion: 0, revision: 0, reason: 'let me in' }), code('FORBIDDEN'))
  }
  for (const role of ['superAdmin', 'root', '', null]) await assert.rejects(R.roleState(p, sa, role), code('BAD_ROLE'))
})

test('drafts refuse ceiling, unknown, reserved, duplicate, dependency and lock violations', async () => {
  const base = DEFAULT_GRANTS.orderManager
  for (const grants of [[...base, 'staff.manage'], [...base, 'nope.x'], [...base, 'refunds.execute'], [...base, base[0]!], without('orderManager', 'orders.read'), without('orderManager', 'profile.edit'), without('orderManager', 'orders.dispatch'), []]) {
    await assert.rejects(draft('orderManager', grants), code('INVALID_GRANTS'), JSON.stringify(grants.slice(-2)))
  }
  assert.equal(await count('role-config-drafts'), 0)
})

test('a draft changes nothing live; a second editor with an old revision is refused', async () => {
  await draft('storeManager', without('storeManager', 'customers.read', 'customers.setup.resend'))
  assert.equal(can(await withRoleConfig(p, sm), 'customers.read'), true)
  await assert.rejects(R.saveDraft(p, sa, { role: 'storeManager', grants: DEFAULT_GRANTS.storeManager, baseVersion: 0, revision: 0 }), code('CONFLICT'))
})

test('review shows the difference and the affected staff', async () => {
  const s = await state('storeManager')
  const r = await R.reviewChange(p, sa, { role: 'storeManager', operation: 'publish', revision: s.revision })
  assert.deepEqual(r.removed.map((x) => x.id).sort(), ['customers.read', 'customers.setup.resend'])
  assert.equal(r.added.length, 0); assert.deepEqual(r.affectedStaff.map((x) => x.id), [sm.id]); assert.deepEqual(r.problems, [])
})

test('publish needs a real reason', async () => {
  for (const reason of ['', '     ', 'abc', 'x'.repeat(501)]) await assert.rejects(publish('storeManager', reason))
  assert.equal(await count('role-config-versions'), 0)
})

test('if the audit write fails, nothing is published', async () => {
  await installAuditStore(p, { beforeWrite: () => { throw new Error('disk full') } })
  await assert.rejects(publish('storeManager'))
  await installAuditStore(p)
  assert.equal(await count('role-config-versions'), 0)
})

test('publish signs out that role only, records history and audit, and changes access', async () => {
  const a = await login(sm), b = await login(om), c = await login(sa)
  const customers = async (cookie: string) => (await call('/customers', { headers: { cookie } })).status
  assert.ok(await me(a)); assert.equal(await customers(a), 200, 'REST requests carry the resolved configuration')
  const r = await publish('storeManager')
  assert.equal(r.version, 1); assert.equal(r.cleanupFailed, 0)
  assert.equal(await me(a), null, 'affected session refused')
  assert.ok(await me(b), 'other role stays'); assert.ok(await me(c))
  assert.equal(can(await withRoleConfig(p, sm), 'customers.read'), false)
  const fresh = await login(sm)
  assert.ok(await me(fresh)); assert.equal(await customers(fresh), 403, 'removed permission enforced over REST')
  assert.equal((await call('/orders', { headers: { cookie: fresh } })).status, 200, 'kept permission still works')
  const [row] = (await state('storeManager')).history
  assert.equal(row!.operation, 'publish'); assert.equal(row!.previousGrants.length, DEFAULT_GRANTS.storeManager.length)
  assert.equal((await p.count({ collection: 'audit-log', overrideAccess: true, where: { action: { equals: 'role-config.publish' } } })).totalDocs, 1)
})

test('a session left behind by a failed cleanup is still refused', async () => {
  const cookie = await login(om)
  await sql(`UPDATE staff_sessions SET role_config_version = 99 WHERE user_id = '${om.id}'`)
  assert.equal(await me(cookie), null)
})

test('the local-jwt fallback never authenticates staff, even with a live session', async () => {
  const cookie = await login(om)
  assert.ok(await me(cookie))
  const jwt = (p as any).authStrategies.find((s: any) => s.name === 'local-jwt')
  const out = await jwt.authenticate({ payload: p, headers: new Headers({ cookie }), strategyName: 'local-jwt' })
  assert.equal(out.user, null)
})

test('a staff actor without a resolved configuration is denied', () => {
  const { roleConfig, ...bare } = sm
  assert.equal(can(bare, 'orders.read'), false)
  assert.equal(can({ ...bare, roleConfig: om.roleConfig }, 'orders.read'), false, 'another role’s configuration does not count')
})

test('two publishes from the same base: exactly one wins; the database refuses a duplicate version', async () => {
  await draft('financeManager', without('financeManager', 'payments.confirmManual'))
  const s = await state('financeManager')
  const input = { role: 'financeManager', baseVersion: 0, revision: s.revision, reason: 'Race for version one' }
  const results = await Promise.allSettled([R.publishDraft(p, sa, input), R.publishDraft(p, sa, input)])
  assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1)
  assert.equal((results.find((x) => x.status === 'rejected') as any).reason.code, 'CONFLICT')
  await assert.rejects(sql(`INSERT INTO role_config_versions (key, role, version, previous_grants, grants, operation, reason, actor_id, at, audit_event_id) VALUES ('financeManager:1','financeManager',1,'[]','[]','publish','x','1','2026-01-01','x')`), /UNIQUE|unique/)
})

test('a removed permission is enforced on a real order', async () => {
  const { hold } = await h.product(5); const order = await hold()
  const user = await withRoleConfig(p, fm)
  await assert.rejects(p.update({ collection: 'orders', id: order.id, data: { status: 'paid' }, user, overrideAccess: false }))
  assert.equal((await h.read(order.id) as any).status, 'awaiting_payment')
})

test('restore and reset create new versions and keep history', async () => {
  await assert.rejects(R.resetToDefault(p, sa, { role: 'storeManager', baseVersion: 1, reason: '' }))
  assert.equal((await R.resetToDefault(p, sa, { role: 'storeManager', baseVersion: 1, reason: 'Back to approved set' })).version, 2)
  await assert.rejects(R.resetToDefault(p, sa, { role: 'storeManager', baseVersion: 2, reason: 'Back to approved set' }), code('NO_CHANGE'))
  await assert.rejects(R.restoreVersion(p, sa, { role: 'storeManager', version: 1, baseVersion: 1, reason: 'stale screen' }), code('CONFLICT'))
  assert.equal((await R.restoreVersion(p, sa, { role: 'storeManager', version: 1, baseVersion: 2, reason: 'Restore trimmed set' })).version, 3)
  assert.deepEqual((await state('storeManager')).history.map((x) => [x.version, x.operation]), [[3, 'restore'], [2, 'reset'], [1, 'publish']])
})

test('history and drafts cannot be changed, deleted or forged; the database protects history', async () => {
  for (const collection of ['role-config-versions', 'role-config-drafts'] as any[]) {
    const id = (await p.find({ collection, limit: 1, overrideAccess: true })).docs[0]!.id
    await assert.rejects(p.update({ collection, id, data: { role: 'x' } as any, overrideAccess: true }))
    await assert.rejects(p.delete({ collection, id, overrideAccess: true }))
    await assert.rejects(p.create({ collection, data: { key: 'forged', role: 'storeManager' } as any, overrideAccess: true }))
  }
  await assert.rejects(sql(`DELETE FROM role_config_versions`), /append-only/)
  await assert.rejects(sql(`UPDATE role_config_versions SET grants = '[]'`), /append-only/)
})

test('endpoints: same origin and Super Admin only', async () => {
  const admin = await login(sa), staff = await login(om)
  const post = (cookie: string, origin: string | null) => call('/role-config-versions/review', { method: 'POST', headers: { cookie, 'content-type': 'application/json', ...(origin ? { origin } : {}) }, body: JSON.stringify({ role: 'storeManager', operation: 'reset' }) })
  assert.equal((await post(admin, 'http://localhost:3000')).status, 200)
  assert.equal((await post(admin, 'https://evil.example')).status, 403)
  assert.equal((await post(admin, null)).status, 403)
  assert.equal((await post(staff, 'http://localhost:3000')).status, 403)
})

test('own summary reflects the published configuration', async () => {
  const s = permissionSummary(await withRoleConfig(p, sm))!
  const ids = Object.values(s.groups).flat().map((x) => x.id)
  assert.ok(ids.includes('permissions.viewOwn') && !ids.includes('customers.read'))
})

// B07: the invitation endpoint is the only way to add staff; direct create stays denied.
test('staff invitation endpoint: Super Admin + same origin only; direct create is denied', async () => {
  const admin = await login(sa), staff = await login(om)
  const inv = (cookie: string, origin: string | null, email: string, role = 'orderManager') => call('/users/invite', { method: 'POST', headers: { cookie, 'content-type': 'application/json', ...(origin ? { origin } : {}) }, body: JSON.stringify({ email, name: 'New Person', role, mode: 'temporary' }) })
  assert.equal((await inv(admin, 'https://evil.example', 'x1@example.org')).status, 403)
  assert.equal((await inv(admin, null, 'x1@example.org')).status, 403)
  assert.equal((await inv(staff, 'http://localhost:3000', 'x1@example.org')).status, 403)
  assert.equal((await inv('', 'http://localhost:3000', 'x1@example.org')).status, 403)
  const sup = await inv(admin, 'http://localhost:3000', 'x2@example.org', 'superAdmin')
  assert.equal(sup.status, 400) // needs explicit confirmation
  const ok = await inv(admin, 'http://localhost:3000', 'x3@example.org')
  assert.equal(ok.status, 200)
  const body: any = await ok.json()
  assert.ok(body.ok && typeof body.temporaryPassword === 'string')
  assert.equal((await inv(admin, 'http://localhost:3000', 'x3@example.org')).status, 400) // duplicate
  // crafted direct creates are refused, over REST and the Local API with access enforced
  const direct = await call('/users', { method: 'POST', headers: { cookie: admin, 'content-type': 'application/json', origin: 'http://localhost:3000' }, body: JSON.stringify({ email: 'x4@example.org', password: PASS, role: 'superAdmin' }) })
  assert.ok(direct.status >= 400)
  await assert.rejects(() => p.create({ collection: 'users', user: sa, overrideAccess: false, data: { email: 'x5@example.org', password: PASS, role: 'superAdmin' } as any }))
  assert.equal((await p.count({ collection: 'users', where: { email: { in: ['x2@example.org', 'x4@example.org', 'x5@example.org'] } } })).totalDocs, 0)
})
