// T34: read-only pending-accounts list for staff.
// Run: node --import tsx --test tests/pending-accounts.test.mts
import { signedIn } from './helpers/roleConfig.mts'
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const rnd = () => randomUUID().replace(/-/g, '').slice(0, 20)
Object.assign(process.env, { RESEND_API_KEY: 'local-fixture', STRIPE_SECRET_KEY: 'sk_test_t34' + rnd(), STRIPE_WEBHOOK_SECRET: 'whsec_t34' + rnd(), CRON_SECRET: randomUUID() })
const { startHarness } = await import('./helpers/harness.mts')
const h = await startHarness()
const { p } = h
const tok = await import('../src/lib/setupTokens.ts')
const { afterOrderCreated } = await import('../src/lib/order.ts')
const { findCustomerByEmail } = await import('../src/lib/customer.ts')
const { listPendingAccounts, AccessDenied, PAGE_SIZE_MAX } = await import('../src/lib/pendingAccounts.ts')

const originalFetch = globalThis.fetch
globalThis.fetch = (async () => Response.json({ id: 'local' })) as any
after(async () => { globalThis.fetch = originalFetch; await h.stop() })
await p.updateGlobal({ slug: 'email-settings', data: { provider: 'resend', senderEmail: 'store@example.org' } })

let n = 0
const email = (tag = 'p') => `t34${tag}${++n}-${rnd()}@example.org`
const { hold } = await h.product(500)
const mkStaff = async (role: string) => signedIn({ ...(await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: `staff-${rnd()}@example.org`, password: 'Tq7#vLm9-Xe2!f' + rnd(), role } as any })), collection: 'users' as const })
const sa = await mkStaff('superAdmin'), sm = await mkStaff('storeManager'), om = await mkStaff('orderManager'), cm = await mkStaff('contentManager')

async function pendingViaCheckout(name = 'Pending Person') {
  const buyer = email()
  const order = await hold({ customerEmail: buyer, customerName: name, accountOptIn: true, accountOptInAt: new Date().toISOString() }, 1)
  await p.update({ collection: 'orders', id: order.id, data: { status: 'paid', paidAt: new Date().toISOString(), amountPaid: order.total }, context: { stockHandled: true } })
  await afterOrderCreated(p, order)
  return { buyer, order: await h.read(order.id), customer: (await findCustomerByEmail(p, buyer)) as any }
}
const pw = () => 'Tq7#vLm9-Xe2!' + rnd()
const ids = (page: any) => page.rows.map((r: any) => String(r.id))

test('T34 1 staff with customers.read can view; content manager, visitors and shoppers cannot', async () => {
  const a = await pendingViaCheckout()
  for (const staff of [sa, sm, om]) assert.ok(ids(await listPendingAccounts(p, staff, { q: a.buyer })).includes(String(a.customer.id)))
  for (const who of [cm, null, undefined, { ...a.customer, collection: 'customers' }]) await assert.rejects(listPendingAccounts(p, who as any), AccessDenied)
})

test('T34 2 classification uses the account-state fields, not a missing password or an unverified email alone', async () => {
  const pending = await pendingViaCheckout()
  const completed = await pendingViaCheckout()
  await p.update({ collection: 'customers', id: completed.customer.id, data: { passwordSet: true, setupCompletedAt: new Date().toISOString() } as any })
  // not from the checkout flow: self-registered, unverified; and one oddly marked "no password" but self-registered
  const selfUnverified: any = await p.create({ collection: 'customers', data: { email: email('s'), password: pw(), emailVerified: false } as any })
  const selfNoPw: any = await p.create({ collection: 'customers', data: { email: email('s'), password: pw(), passwordSet: false } as any })
  // an order-made account that is verified but still has no password chosen is STILL pending (verification is not the test)
  const verifiedPending = await pendingViaCheckout()
  await p.update({ collection: 'customers', id: verifiedPending.customer.id, data: { emailVerified: true } as any })

  const pend = ids(await listPendingAccounts(p, sa, { filter: 'pending', limit: 50 }))
  assert.ok(pend.includes(String(pending.customer.id)))
  assert.ok(pend.includes(String(verifiedPending.customer.id)))
  assert.ok(!pend.includes(String(completed.customer.id)))
  for (const wrong of [selfUnverified, selfNoPw]) for (const f of ['pending', 'completed', 'all'] as const) assert.ok(!ids(await listPendingAccounts(p, sa, { filter: f, limit: 50 })).includes(String(wrong.id)), `${f} never lists a non-checkout account`)
  assert.ok(ids(await listPendingAccounts(p, sa, { filter: 'completed', limit: 50 })).includes(String(completed.customer.id)))
  const row = (await listPendingAccounts(p, sa, { q: completed.buyer, filter: 'all' })).rows[0]
  assert.equal(row.state, 'completed'); assert.equal(row.canResend, false)
})

test('T34 3 eligible vs ineligible pending accounts, token status, and who may resend', async () => {
  const ok = await pendingViaCheckout()
  const refunded = await pendingViaCheckout()
  await p.update({ collection: 'orders', id: refunded.order.id, data: { status: 'refunded' }, context: { stockHandled: true } })
  const r1 = (await listPendingAccounts(p, sa, { q: ok.buyer })).rows[0]
  assert.equal(r1.state, 'pending_eligible'); assert.equal(r1.problem, null); assert.equal(r1.orderNumber, ok.order.orderNumber)
  assert.equal(r1.token, 'active'); assert.ok(r1.tokenExpiresAt && r1.lastIssuedAt)
  assert.equal(r1.canResend, true)
  assert.equal((await listPendingAccounts(p, sm, { q: ok.buyer })).rows[0].canResend, true)
  assert.equal((await listPendingAccounts(p, om, { q: ok.buyer })).rows[0].canResend, false, 'order manager may look, not resend')
  const r2 = (await listPendingAccounts(p, sa, { q: refunded.buyer })).rows[0]
  assert.equal(r2.state, 'pending_ineligible'); assert.equal(r2.problem, 'refunded'); assert.equal(r2.canResend, false)
  // token states
  const row: any = (await p.find({ collection: 'account-setup-tokens', depth: 0, where: { customer: { equals: ok.customer.id } } })).docs[0]
  await p.update({ collection: 'account-setup-tokens', id: row.id, data: { expiresAt: new Date(Date.now() - 1000).toISOString() } } as any)
  assert.equal((await listPendingAccounts(p, sa, { q: ok.buyer })).rows[0].token, 'expired')
  await tok.revokeSetupTokens(p, { customerId: ok.customer.id })
  assert.equal((await listPendingAccounts(p, sa, { q: ok.buyer })).rows[0].token, 'revoked')
})

test('T34 4 pagination, search and bounded page size', async () => {
  const made: any[] = []
  for (let i = 0; i < 7; i++) made.push(await p.create({ collection: 'customers', data: { email: email('pg'), name: 'PageTest ' + i, password: pw(), passwordSet: false, accountOrigin: 'order_opt_in' } as any }))
  const first = await listPendingAccounts(p, sa, { q: 'PageTest', limit: 3, page: 1 })
  const second = await listPendingAccounts(p, sa, { q: 'PageTest', limit: 3, page: 2 })
  const third = await listPendingAccounts(p, sa, { q: 'PageTest', limit: 3, page: 3 })
  assert.deepEqual([first.totalDocs, first.totalPages, first.rows.length, second.rows.length, third.rows.length], [7, 3, 3, 3, 1])
  assert.equal(new Set([...ids(first), ...ids(second), ...ids(third)]).size, 7, 'no row repeats across pages')
  assert.equal((await listPendingAccounts(p, sa, { limit: 100000 })).limit, PAGE_SIZE_MAX)
  assert.equal((await listPendingAccounts(p, sa, { limit: -4, page: -2 })).page, 1)
  assert.equal((await listPendingAccounts(p, sa, { q: 'no-such-person-' + rnd() })).rows.length, 0)
  // an account with no linked order still shows (as not sendable), without any order history
  const lone = (await listPendingAccounts(p, sa, { q: made[0].email })).rows[0]
  assert.equal(lone.state, 'pending_ineligible'); assert.equal(lone.orderNumber, null); assert.equal(lone.token, 'none')
})

test('T34 5 a page costs a fixed three queries, not one per customer', async () => {
  for (let i = 0; i < 4; i++) await pendingViaCheckout('Batch ' + i)
  const real = p.find.bind(p)
  let calls = 0
  ;(p as any).find = (...a: any[]) => { calls++; return (real as any)(...a) }
  try {
    const page = await listPendingAccounts(p, sa, { filter: 'pending', limit: 10 })
    assert.ok(page.rows.length >= 4)
    assert.equal(calls, 3)
  } finally { (p as any).find = real }
})

test('T34 6 nothing sensitive is returned, and nothing is changed by listing', async () => {
  const a = await pendingViaCheckout()
  const tokensBefore = (await p.find({ collection: 'account-setup-tokens', depth: 0, limit: 500 })).totalDocs
  const ordersBefore = JSON.stringify(await h.read(a.order.id))
  const customerBefore = JSON.stringify(await p.findByID({ collection: 'customers', id: a.customer.id, depth: 0 }))
  const page = await listPendingAccounts(p, sa, { q: a.buyer, filter: 'all' })
  const text = JSON.stringify(page)
  assert.deepEqual(Object.keys(page.rows[0]).sort(), ['canResend', 'createdAt', 'email', 'id', 'lastIssuedAt', 'name', 'orderId', 'orderNumber', 'problem', 'state', 'token', 'tokenExpiresAt'])
  for (const forbidden of ['tokenHash', '/track/', 'trackingUrl', 'upiReference', 'upiProof', 'paymentResponse', 'stripeSessionId', 'password', 'sessions', 'linkVersion']) assert.equal(text.includes(forbidden), false, forbidden)
  assert.equal((await p.find({ collection: 'account-setup-tokens', depth: 0, limit: 500 })).totalDocs, tokensBefore, 'no setup code was made')
  assert.equal(JSON.stringify(await h.read(a.order.id)), ordersBefore)
  assert.equal(JSON.stringify(await p.findByID({ collection: 'customers', id: a.customer.id, depth: 0 })), customerBefore)
})
