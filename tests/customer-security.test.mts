// T35: customer account security hardening (logout sessions, closed REST auth endpoints, rate limits, staff access).
// Run: node --import tsx --test tests/customer-security.test.mts
import { signedIn } from './helpers/roleConfig.mts'
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const rnd = () => randomUUID().replace(/-/g, '').slice(0, 20)
Object.assign(process.env, { RESEND_API_KEY: 'local-fixture', STRIPE_SECRET_KEY: 'sk_test_t35' + rnd(), STRIPE_WEBHOOK_SECRET: 'whsec_t35' + rnd(), CRON_SECRET: randomUUID() })
const { startHarness } = await import('./helpers/harness.mts')
const h = await startHarness()
const { p } = h
const { endCurrentCustomerSession } = await import('../src/lib/customer.ts')
const lim = await import('../src/lib/customerLimits.ts')
const { setupProblem } = await import('../src/lib/setupTokens.ts')
const { forgotAction } = await import('../src/app/actions/account.ts')
const { Customers } = await import('../src/collections/Customers.ts')

const originalFetch = globalThis.fetch
globalThis.fetch = (async () => Response.json({ id: 'local' })) as any
after(async () => { globalThis.fetch = originalFetch; await h.stop() })

const pw = () => 'Tq7#vLm9-Xe2!' + rnd()
const mkCustomer = (extra: Record<string, any> = {}) => p.create({ collection: 'customers', data: { email: `t35-${rnd()}@example.org`, password: pw(), ...extra } as any }) as Promise<any>
const mkStaff = async (role: string) => signedIn({ ...(await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: `staff-${rnd()}@example.org`, password: 'Tq7#vLm9-Xe2!f' + rnd(), role } as any })), collection: 'users' as const })

test('T35 1 logout ends the session on the server: a copied token stops working, other devices stay signed in', async () => {
  const c = await mkCustomer()
  const password = 'Pw-' + rnd()
  await p.update({ collection: 'customers', id: c.id, data: { password } as any })
  const a: any = await p.login({ collection: 'customers', data: { email: c.email, password } })
  const b: any = await p.login({ collection: 'customers', data: { email: c.email, password } })
  const hdr = (t: string) => new Headers({ Authorization: `JWT ${t}` })
  assert.ok((await p.auth({ headers: hdr(a.token) })).user, 'signed in')
  assert.equal(await endCurrentCustomerSession(p, hdr(a.token)), true)
  assert.equal((await p.auth({ headers: hdr(a.token) })).user, null, 'the token is dead even though nobody cleared a cookie')
  assert.ok((await p.auth({ headers: hdr(b.token) })).user, 'the other device is still signed in')
  assert.equal(await endCurrentCustomerSession(p, hdr(a.token)), false, 'a second logout is harmless')
  assert.equal(await endCurrentCustomerSession(p, new Headers()), false, 'no one signed in')
})

test('T35 2 Payload\'s built-in customer auth endpoints are replaced by refusals; cookies are Secure in production', async () => {
  const paths = (Customers.endpoints as any[]).map((e) => `${e.method} ${e.path}`)
  for (const x of ['login', 'forgot-password', 'reset-password', 'unlock', 'refresh-token']) assert.ok(paths.includes(`post /${x}`), x)
  assert.equal((Customers.auth as any).cookies.sameSite, 'Lax')
  assert.equal((Customers.auth as any).cookies.secure, process.env.NODE_ENV === 'production')
  assert.equal((p.collections as any).customers.config.auth.useSessions, true)
})

test('T35 3 rate limits: per email, per known address; unknown addresses do not share one bucket', async () => {
  const e = `limit-${rnd()}@example.org`, now = Date.now()
  for (let i = 0; i < lim.CUSTOMER_LIMITS.forgotEmail.max; i++) assert.equal(await lim.allowForgot(p, { email: e, ip: 'unknown', now }), true)
  assert.equal(await lim.allowForgot(p, { email: e, ip: 'unknown', now }), false, 'sixth request for one email in an hour is refused')
  assert.equal(await lim.allowForgot(p, { email: `other-${rnd()}@example.org`, ip: 'unknown', now }), true, 'other emails are unaffected')
  assert.equal(await lim.allowForgot(p, { email: e, ip: 'unknown', now: now + 3600_001 }), true, 'the window ends')
  const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`
  for (let i = 0; i < lim.CUSTOMER_LIMITS.registerIp.max; i++) assert.equal(await lim.allowRegister(p, { ip, now }), true)
  assert.equal(await lim.allowRegister(p, { ip, now }), false)
  for (let i = 0; i < 100; i++) assert.equal(await lim.allowRegister(p, { ip: 'unknown', now }), true, 'no known address: no shared bucket that could block everyone')
  for (let i = 0; i < lim.CUSTOMER_LIMITS.setupIp.max; i++) assert.equal(await lim.allowSetupAttempt(p, { ip, now }), true)
  assert.equal(await lim.allowSetupAttempt(p, { ip, now }), false)
})

test('T35 4 forgot-password answers the same for a real address, an unknown one and a limited one', async () => {
  const c = await mkCustomer()
  const ask = async (email: string) => { const fd = new FormData(); fd.set('email', email); return JSON.stringify(await forgotAction(null, fd)) }
  const unknown = await ask(`nobody-${rnd()}@example.org`)
  const answers = new Set<string>([unknown])
  for (let i = 0; i < lim.CUSTOMER_LIMITS.forgotEmail.max + 3; i++) answers.add(await ask(c.email))
  assert.equal(answers.size, 1, 'one identical answer, whether or not a limit applied or the account exists')
})

test('T35 5 staff access follows the permission matrix for customers and orders; shoppers see only their own', async () => {
  const sa = await mkStaff('superAdmin'), sm = await mkStaff('storeManager'), om = await mkStaff('orderManager'), fm = await mkStaff('financeManager'), cm = await mkStaff('contentManager')
  const me = await mkCustomer(), other = await mkCustomer()
  const { hold } = await h.product(50)
  const mine = await hold({ customer: me.id, customerEmail: me.email }, 1)
  await hold({ customer: other.id, customerEmail: other.email }, 1)
  const read = (collection: any, user: any) => p.find({ collection, user, overrideAccess: false, depth: 0, limit: 100 } as any)
  for (const who of [sa, sm, om, fm]) { assert.ok((await read('customers', who)).totalDocs >= 2); assert.ok((await read('orders', who)).totalDocs >= 2) }
  await assert.rejects(read('customers', cm)); await assert.rejects(read('orders', cm))
  await assert.rejects(read('customers', null)); await assert.rejects(read('orders', undefined))
  const asMe = { ...me, collection: 'customers' }
  assert.deepEqual((await read('customers', asMe)).docs.map((d: any) => d.id), [me.id])
  assert.deepEqual((await read('orders', asMe)).docs.map((d: any) => d.id), [mine.id])
  // writes: only customers.edit (super admin) changes a customer; order changes need a processing / payment permission
  const edit = (collection: any, user: any, id: any, data: any) => p.update({ collection, id, data, user, overrideAccess: false, depth: 0, context: { stockHandled: true } } as any)
  await assert.rejects(edit('customers', sm, me.id, { name: 'X' })); await assert.rejects(edit('customers', cm, me.id, { name: 'X' }))
  await edit('customers', sa, me.id, { name: 'Edited by admin' })
  await assert.rejects(edit('orders', cm, mine.id, { trackingNumber: 'X' }))
  await edit('orders', om, mine.id, { trackingNumber: 'TRK1' })
  await edit('orders', fm, mine.id, { trackingNumber: 'TRK2' })
})

test('T35 6 the shared eligibility rule names why an account cannot be activated', async () => {
  const c = { id: 1, email: 'A@x.org', accountOrigin: 'order_opt_in', passwordSet: false }
  const o = { customer: 1, customerEmail: 'a@X.org', accountOptIn: true, accountOptInHandledAt: 'x', status: 'paid', customerType: 'guest' }
  assert.equal(setupProblem(c, o), null)
  assert.equal(setupProblem(c, { ...o, status: 'cancelled', paidAt: '2026-01-01' }), null, 'paid then cancelled still qualifies')
  assert.equal(setupProblem(c, { ...o, status: 'refunded' }), 'refunded')
  assert.equal(setupProblem(c, { ...o, status: 'awaiting_payment' }), 'not_paid')
  assert.equal(setupProblem(c, { ...o, accountOptIn: false }), 'no_opt_in')
  assert.equal(setupProblem(c, { ...o, customer: 2 }), 'order_not_linked')
  assert.equal(setupProblem(c, { ...o, customerEmail: 'b@x.org' }), 'email_mismatch')
  assert.equal(setupProblem(c, { ...o, customerType: 'account' }), 'not_guest_order')
  assert.equal(setupProblem({ ...c, passwordSet: true }, o), 'not_pending_account')
  assert.equal(setupProblem({ ...c, accountOrigin: 'self_registered' }, o), 'not_pending_account')
  assert.equal(setupProblem(null, o), 'missing')
})
