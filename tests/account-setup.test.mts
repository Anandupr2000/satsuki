// T23 (one-time setup codes, customer flags) and T24 (consent-aware account creation, current order only).
// Run: node --import tsx --test tests/account-setup.test.mts
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { startHarness } from './helpers/harness.mts'

process.env.RESEND_API_KEY = 'local-fixture'
const h = await startHarness()
const { p } = h
const tok = await import('../src/lib/setupTokens.ts')
const { orderToken, hashSetupToken } = await import('../src/lib/orderToken.ts')
const { addPending } = await import('../src/lib/pendingOrders.ts')
const { afterOrderCreated } = await import('../src/lib/order.ts')
const { ensureConsentAccount, findCustomerByEmail } = await import('../src/lib/customer.ts')
const { hasActiveAccount } = await import('../src/lib/orderLinks.ts')

const mails: { to: string[]; subject: string; text: string }[] = []
const originalFetch = globalThis.fetch
globalThis.fetch = (async (url: any, opts: any) => {
  assert.equal(url, 'https://api.resend.com/emails')
  mails.push(JSON.parse(String(opts.body)))
  return Response.json({ id: 'local' })
}) as any
after(async () => { globalThis.fetch = originalFetch; await h.stop() })
await p.updateGlobal({ slug: 'email-settings', data: { provider: 'resend', senderEmail: 'store@example.org' } })

let n = 0
const email = () => `buyer${++n}@example.org`
const { hold } = await h.product(500)
async function paidOrder(extra: Record<string, any> = {}, paid = true) {
  const order = await hold({ customerEmail: email(), ...extra }, 1)
  if (!paid) return order
  return p.update({ collection: 'orders', id: order.id, data: { status: 'paid', paidAt: new Date().toISOString(), amountPaid: order.total }, context: { stockHandled: true } })
}
const mkCustomer = (e = email(), extra: Record<string, any> = {}) =>
  p.create({ collection: 'customers', data: { email: e, password: 'Tq7#vLm9-Xe2!' + n, emailVerified: false, ...extra } })
const tokenRows = async () => (await p.find({ collection: 'account-setup-tokens', limit: 200, depth: 0 })).docs as any[]

// ---------------- T23 ----------------
test('T23 a code works once, for its own customer and order, and is stored only as a hash', async () => {
  const c = await mkCustomer(); const o = await paidOrder()
  const { token, expiresAt } = await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: c.id, orderId: o.id })
  assert.match(token, /^[A-Za-z0-9_-]{43}$/)
  const rows = await tokenRows()
  assert.ok(!JSON.stringify(rows).includes(token), 'the code itself is never stored')
  assert.ok(rows.some((r) => r.tokenHash === hashSetupToken('email_setup', token)))
  assert.ok(new Date(expiresAt).getTime() > Date.now())

  const grant = await tok.consumeSetupToken(p, 'email_setup', token, { orderNumber: o.orderNumber, customerId: c.id })
  assert.deepEqual([String(grant?.customerId), String(grant?.orderId), grant?.purpose], [String(c.id), String(o.id), 'email_setup'])
  assert.equal(await tok.consumeSetupToken(p, 'email_setup', token), null, 'replay is refused')
  assert.equal(await tok.checkSetupToken(p, 'email_setup', token), null)
})

test('T23 lifetimes: email 24 hours, browser 30 minutes, and expired codes are refused', async () => {
  assert.equal(tok.SETUP_TTL_MS.email_setup, 24 * 3600_000)
  assert.equal(tok.SETUP_TTL_MS.browser_setup, 30 * 60_000)
  const c = await mkCustomer(); const o = await paidOrder()
  const now = Date.now()
  const e = await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: c.id, orderId: o.id, now })
  const b = await tok.issueSetupToken(p, { purpose: 'browser_setup', customerId: c.id, orderId: o.id, now })
  assert.equal(Math.round((new Date(e.expiresAt).getTime() - now) / 60_000), 24 * 60)
  assert.equal(Math.round((new Date(b.expiresAt).getTime() - now) / 60_000), 30)
  assert.equal(await tok.checkSetupToken(p, 'browser_setup', b.token, {}, now + 31 * 60_000), null)
  assert.ok(await tok.checkSetupToken(p, 'email_setup', e.token, {}, now + 31 * 60_000), 'the email code outlives the browser code')
  assert.equal(await tok.consumeSetupToken(p, 'email_setup', e.token, {}, now + 25 * 3600_000), null)
})

test('T23 purposes are isolated from each other and from tracking and pending-order codes', async () => {
  const c = await mkCustomer(); const o = await paidOrder()
  const e = await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: c.id, orderId: o.id })
  const b = await tok.issueSetupToken(p, { purpose: 'browser_setup', customerId: c.id, orderId: o.id })
  assert.equal(await tok.consumeSetupToken(p, 'browser_setup', e.token), null)
  assert.equal(await tok.consumeSetupToken(p, 'email_setup', b.token), null)
  assert.notEqual(hashSetupToken('email_setup', e.token), hashSetupToken('browser_setup', e.token))
  for (const wrong of [orderToken(o.orderNumber, 1), addPending(null, o.orderNumber, Date.now() + 60_000), '', 'x'.repeat(43), 'a'.repeat(44), null as any])
    assert.equal(await tok.consumeSetupToken(p, 'email_setup', wrong), null)
  // Neither real code was used up by those attempts.
  assert.ok(await tok.consumeSetupToken(p, 'email_setup', e.token))
  assert.ok(await tok.consumeSetupToken(p, 'browser_setup', b.token))
})

test('T23 a code bound to one order or customer is refused for another', async () => {
  const c = await mkCustomer(); const other = await mkCustomer(); const o = await paidOrder(); const o2 = await paidOrder()
  const { token } = await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: c.id, orderId: o.id })
  assert.equal(await tok.consumeSetupToken(p, 'email_setup', token, { orderNumber: o2.orderNumber }), null)
  assert.equal(await tok.consumeSetupToken(p, 'email_setup', token, { orderId: o2.id }), null)
  assert.equal(await tok.consumeSetupToken(p, 'email_setup', token, { customerId: other.id }), null)
  assert.ok(await tok.consumeSetupToken(p, 'email_setup', token, { orderNumber: o.orderNumber, customerId: c.id }), 'still good for the right ones')
})

test('T23 five simultaneous uses of one code succeed exactly once', async () => {
  const c = await mkCustomer(); const o = await paidOrder()
  const { token } = await tok.issueSetupToken(p, { purpose: 'browser_setup', customerId: c.id, orderId: o.id })
  const results = await Promise.all(Array.from({ length: 5 }, () => tok.consumeSetupToken(p, 'browser_setup', token)))
  assert.equal(results.filter(Boolean).length, 1)
})

test('T23 a new code cancels the older one; revoke cancels all unused codes', async () => {
  const c = await mkCustomer(); const o = await paidOrder()
  const first = await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: c.id, orderId: o.id })
  const second = await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: c.id, orderId: o.id })
  assert.equal(await tok.checkSetupToken(p, 'email_setup', first.token), null)
  assert.ok(await tok.checkSetupToken(p, 'email_setup', second.token))
  await tok.revokeSetupTokens(p, { customerId: c.id })
  assert.equal(await tok.checkSetupToken(p, 'email_setup', second.token), null)
})

test('T23 shoppers, visitors and finance staff cannot read, make or change codes; housekeeping removes old ones', async () => {
  const c = await mkCustomer(); const o = await paidOrder()
  const { token } = await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: c.id, orderId: o.id })
  const shopper = { ...c, collection: 'customers' }
  const finance = { ...(await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: email(), password: 'Tq7#vLm9-Xe2!f', role: 'finance' } })), collection: 'users' }
  for (const user of [undefined, shopper, finance]) {
    await assert.rejects(p.find({ collection: 'account-setup-tokens', user, overrideAccess: false }), undefined, 'read')
    await assert.rejects(p.create({ collection: 'account-setup-tokens', user, overrideAccess: false, data: { tokenHash: 'x', purpose: 'email_setup', customer: c.id, order: o.id, expiresAt: new Date().toISOString() } } as any), undefined, 'create')
  }
  assert.ok(await tok.checkSetupToken(p, 'email_setup', token))
  const later = Date.now() + 40 * 24 * 3600_000
  assert.ok((await tok.purgeSetupTokens(p, later)) >= 1)
  assert.equal(await tok.checkSetupToken(p, 'email_setup', token, {}, later), null)
})

test('T23 account flags: older and self-made accounts count as having a password; flags are staff-only', async () => {
  const c = await mkCustomer()
  const row: any = await p.findByID({ collection: 'customers', id: c.id, depth: 0 })
  assert.equal(row.passwordSet, true)
  assert.equal(row.accountOrigin, 'self_registered')
  const seen: any = await p.findByID({ collection: 'customers', id: c.id, depth: 0, user: { ...c, collection: 'customers' }, overrideAccess: false })
  for (const k of ['passwordSet', 'accountOrigin', 'setupCompletedAt']) assert.ok(!(k in seen) || seen[k] === undefined, k)
})

// ---------------- T24 ----------------
test('T24 consent + successful payment creates one unverified, password-less account and links only this order', async () => {
  const buyer = email()
  const older = await paidOrder({ customerEmail: buyer })           // an earlier guest order of the same person
  const o = await paidOrder({ customerEmail: buyer, accountOptIn: true, accountOptInAt: new Date().toISOString() })
  mails.length = 0
  await afterOrderCreated(p, o)
  const c: any = await findCustomerByEmail(p, buyer)
  assert.ok(c)
  assert.deepEqual([c.emailVerified, c.passwordSet, c.accountOrigin], [false, false, 'order_opt_in'])
  const after = await h.read(o.id)
  assert.equal(String(after.customer), String(c.id))
  assert.equal(after.customerType, 'guest', 'not account-accessible until activation')
  assert.ok(after.accountOptInHandledAt)
  assert.equal(hasActiveAccount(after), false)
  assert.equal((await h.read(older.id)).customer ?? null, null, 'older guest orders wait for mailbox verification')
  // The receipt is still the guest one: it carries the private tracking link.
  assert.equal(mails.length, 1)
  assert.match(mails[0].text, /localhost:3000\/track\//)
  assert.doesNotMatch(mails[0].text, /after logging in/)
  // Nobody can log in with the hidden random password, and the account holds no usable credentials.
  await assert.rejects(p.login({ collection: 'customers', data: { email: buyer, password: 'password' } }))
})

test('T24 no tick, no account', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer })
  await afterOrderCreated(p, o)
  assert.equal(await findCustomerByEmail(p, buyer), null)
})

test('T24 an unpaid, abandoned or failed checkout never creates an account', async () => {
  for (const status of ['awaiting_payment', 'expired', 'payment_failed', 'cancelled']) {
    const buyer = email()
    const o = await paidOrder({ customerEmail: buyer, accountOptIn: true }, false)
    if (status !== 'awaiting_payment') await p.update({ collection: 'orders', id: o.id, data: { status }, context: { stockHandled: true } })
    const r = await ensureConsentAccount(p, o.id)
    assert.equal(r.status, 'skipped', status)
    await afterOrderCreated(p, o).catch(() => undefined)
    assert.equal(await findCustomerByEmail(p, buyer), null, status)
    assert.equal((await h.read(o.id)).accountOptInHandledAt ?? null, null, status + ' stays open')
  }
})

test('T24 repeated and simultaneous payment events make one account and send one receipt', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer, accountOptIn: true })
  mails.length = 0
  await Promise.all([afterOrderCreated(p, o), ensureConsentAccount(p, o.id), ensureConsentAccount(p, o.id), afterOrderCreated(p, o)])
  await afterOrderCreated(p, o)
  const all = (await p.find({ collection: 'customers', where: { email: { equals: buyer } }, limit: 10, depth: 0 })).docs
  assert.equal(all.length, 1)
  assert.equal(mails.length, 1)
})

test('T24 two consenting orders at once for one email still give one account; the second order is not attached', async () => {
  const buyer = email()
  const a = await paidOrder({ customerEmail: buyer, accountOptIn: true }); const b = await paidOrder({ customerEmail: buyer, accountOptIn: true })
  const rs = await Promise.all([ensureConsentAccount(p, a.id), ensureConsentAccount(p, b.id)])
  assert.deepEqual(rs.map((r) => r.status).sort(), ['created', 'existing'])
  assert.equal((await p.find({ collection: 'customers', where: { email: { equals: buyer } }, depth: 0 })).docs.length, 1)
})

test('T24 an existing unverified account is never duplicated, taken over, attached or given a new password', async () => {
  const buyer = email()
  const existing = await mkCustomer(buyer, { emailVerified: false, password: 'Known-Tq7#vLm9-Xe2!' })
  const o = await paidOrder({ customerEmail: buyer, accountOptIn: true })
  await afterOrderCreated(p, o)
  const after = await h.read(o.id)
  assert.equal(after.customer ?? null, null)
  assert.ok(after.accountOptInHandledAt)
  const row: any = await p.findByID({ collection: 'customers', id: existing.id, depth: 0 })
  assert.deepEqual([row.emailVerified, row.passwordSet, row.accountOrigin], [false, true, 'self_registered'])
  const login: any = await p.login({ collection: 'customers', data: { email: buyer, password: 'Known-Tq7#vLm9-Xe2!' } })
  assert.ok(login.token, 'the original password still works: nothing was overwritten')
})

test('T24 an existing verified account keeps the normal flow: the order joins it and the receipt points to login', async () => {
  const buyer = email()
  const existing = await mkCustomer(buyer, { emailVerified: true })
  const o = await paidOrder({ customerEmail: buyer, accountOptIn: true })
  mails.length = 0
  await afterOrderCreated(p, o)
  const after = await h.read(o.id)
  assert.equal(String(after.customer), String(existing.id))
  assert.equal(after.customerType, 'account')
  assert.equal((await p.find({ collection: 'customers', where: { email: { equals: buyer } }, depth: 0 })).docs.length, 1)
  assert.match(mails[0].text, /after logging in/)
})

test('T24 an order with no email address creates nothing and does not break the receipt step', async () => {
  const o = await paidOrder({ customerEmail: null, accountOptIn: true })
  assert.deepEqual(await ensureConsentAccount(p, o.id), { status: 'skipped', reason: 'no-email' })
  await afterOrderCreated(p, o) // returns quietly
})
