// T21 (expired/cancelled orders read as Cancelled, stock released once, no resume) and T22 (the four-step flow).
// Run: node --import tsx --test tests/order-closed-view.test.mts
import { signedIn } from './helpers/roleConfig.mts'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startHarness, fakeStripe } from './helpers/harness.mts'

const h = await startHarness()
const { p } = h
const { ACCOUNT_DEFAULTS } = await import('../src/lib/accountText.ts')
const { toCustomerOrderView, shopperStatusLabel } = await import('../src/lib/orderView.ts')
const { expireStaleOrders } = await import('../src/lib/orderFlow.ts')
const { resumePayment } = await import('../src/lib/resumeOrder.ts')
const { addPending } = await import('../src/lib/pendingOrders.ts')
const { verifyOrderToken, orderToken } = await import('../src/lib/orderToken.ts')
const T = ACCOUNT_DEFAULTS.tracking
after(h.stop)

const view = (o: any, mask = true) => toCustomerOrderView(o, T, { mask })
const past = () => new Date(Date.now() - 60_000).toISOString()

// ---------- T21 ----------
test('T21 an automatically expired order reads Cancelled with the reason and a contact prompt, never paid or processing', async () => {
  const { hold, stockNow } = await h.product(10)
  const order = await hold({ stripeSessionId: 'cs_exp_1' })
  await p.update({ collection: 'orders', id: order.id, data: { expiresAt: past() }, context: { stockHandled: true } })
  assert.equal(await stockNow(), 8)

  const r = await expireStaleOrders(p, fakeStripe(order), 10)
  assert.equal(r.expired, 1)
  const after = await h.read(order.id)
  assert.equal(after.status, 'expired')
  assert.equal(after.stockReserved, false)
  assert.equal(await stockNow(), 10)

  const v = view(after)
  assert.equal(v.statusLabel, 'Cancelled')
  assert.equal(v.closed, true)
  assert.equal(v.contactPrompt, true)
  assert.match(v.notice, new RegExp(T.cancelledReasonExpired.slice(0, 20)))
  assert.ok(!/payment|processing|paid/i.test(v.statusLabel))
  // No step beyond "Order placed" is ticked, and none is current.
  assert.deepEqual(v.steps.map((s) => s.done), [true, false, false, false])
  assert.ok(v.steps.every((s) => !s.current))
})

test('T21 expiry gives the stock back once, however many times it runs', async () => {
  const { hold, stockNow } = await h.product(10)
  const order = await hold({ stripeSessionId: 'cs_exp_2' })
  await p.update({ collection: 'orders', id: order.id, data: { expiresAt: past() }, context: { stockHandled: true } })
  const results = await Promise.all([expireStaleOrders(p, fakeStripe(order), 10), expireStaleOrders(p, fakeStripe(order), 10)])
  await expireStaleOrders(p, fakeStripe(order), 10)
  assert.equal(results.reduce((n, x) => n + x.expired, 0), 1)
  assert.equal(await stockNow(), 10)
})

test('T21 a payment failure and a staff cancellation read as Cancelled with their own reasons', () => {
  const failed = view({ status: 'payment_failed', items: [] })
  assert.equal(failed.statusLabel, 'Cancelled')
  assert.ok(failed.notice.includes(T.cancelledReasonFailed))
  const cancelled = view({ status: 'cancelled', items: [] })
  assert.equal(cancelled.notice, T.cancelledNotice)
  assert.equal(cancelled.contactPrompt, true)
  assert.equal(view({ status: 'refunded', items: [] }).statusLabel, 'Refunded')
})

test('T21 CMS wording is respected for the cancelled state', () => {
  const t = { ...T, statusCancelled: 'Closed', cancelledReasonExpired: 'Time ran out.', cancelledContactText: 'Write to us' }
  const v = toCustomerOrderView({ status: 'expired', items: [] }, t, { mask: true })
  assert.equal(v.statusLabel, 'Closed')
  assert.ok(v.notice.endsWith('Time ran out.'))
})

test('T21 an expired order cannot be resumed, for the browser that started it or the account', async () => {
  const { hold } = await h.product(10)
  const shopper = await p.create({ collection: 'customers', data: { email: 'resume@example.org', password: 'Tq7#vLm9-Xe2!resume', emailVerified: true } })
  const order = await hold({ stripeSessionId: 'cs_exp_3', startedByCustomer: shopper.id })
  await p.update({ collection: 'orders', id: order.id, data: { expiresAt: past() }, context: { stockHandled: true } })
  await expireStaleOrders(p, fakeStripe(order), 10)
  const stripe = { checkout: { sessions: { retrieve: async () => { throw new Error('Stripe must not be asked') } } } } as any
  const cookieValue = addPending(null, order.orderNumber, Date.now() + 600_000)
  assert.deepEqual(await resumePayment(p, stripe, { cookieValue }, order.orderNumber), { kind: 'ended' })
  assert.deepEqual(await resumePayment(p, stripe, { customerId: shopper.id }, order.orderNumber), { kind: 'ended' })
})

test('T21 guest private link and account view both show the cancelled order, with privacy kept', async () => {
  const { hold } = await h.product(10)
  const shopper = await p.create({ collection: 'customers', data: { email: 'view@example.org', password: 'Tq7#vLm9-Xe2!view', emailVerified: true } })
  const order = await hold({ stripeSessionId: 'cs_exp_4', paidAt: undefined })
  // The same order seen as a guest (masked) and as the owner (full) comes from one function.
  const closed = await p.update({ collection: 'orders', id: order.id, data: { status: 'expired' }, context: { stockHandled: true } })
  const guest = view({ ...closed, shippingAddress: { line1: 'Rosewood House', city: 'Nilambur' } }, true)
  const owner = view({ ...closed, shippingAddress: { line1: 'Rosewood House', city: 'Nilambur' } }, false)
  assert.equal(guest.statusLabel, owner.statusLabel)
  assert.notEqual(guest.address.lines[0], owner.address.lines[0])
  assert.equal(owner.address.lines[0], 'Rosewood House')
  // Internal fields never reach the shopper view.
  const flat = JSON.stringify(guest)
  for (const secret of ['stripeSessionId', 'cs_exp_4', 'stockReserved', 'linkVersion', 'needsReview', 'reviewNote']) assert.ok(!flat.includes(secret), secret)
  // The private link for this order works only with its own code.
  assert.ok(verifyOrderToken(order.orderNumber, 1, orderToken(order.orderNumber, 1)))
  assert.ok(!verifyOrderToken(order.orderNumber, 1, orderToken('SAT-OTHER', 1)))
  // An unpaid order is never visible to an account (no customer link), so nothing leaks through the account pages.
  const seen = await p.find({ collection: 'orders', where: { orderNumber: { equals: order.orderNumber } }, user: { ...shopper, collection: 'customers' }, overrideAccess: false, depth: 0 })
  assert.equal(seen.docs.length, 0)
})

test('T21 regression: cancelling a paid order twice never puts its stock back', async () => {
  const { hold, stockNow } = await h.product(10)
  const order = await hold({})
  await p.update({ collection: 'orders', id: order.id, data: { status: 'paid', paidAt: new Date().toISOString() }, context: { stockHandled: true } })
  assert.equal(await stockNow(), 8)
  await p.update({ collection: 'orders', id: order.id, data: { status: 'cancelled' } })
  await p.update({ collection: 'orders', id: order.id, data: { status: 'cancelled' } })
  assert.equal(await stockNow(), 8)
})

test('T21 an unknown status never claims payment', () => {
  const v = view({ status: 'surprise', items: [] })
  assert.equal(v.statusLabel, T.statusProcessing)
  assert.equal(shopperStatusLabel('surprise', T), T.statusProcessing)
  assert.deepEqual(v.steps.map((s) => s.done), [true, false, false, false])
})

// ---------- T22 ----------
test('T22 the four steps and where each status sits (Packed reads as Order processed)', () => {
  const expected: Record<string, [string, boolean[]]> = {
    awaiting_payment: ['Order placed, processing', [true, false, false, false]],
    paid: ['Order processed', [true, true, false, false]],
    packed: ['Order processed', [true, true, false, false]],
    shipped: ['Shipped', [true, true, true, false]],
    delivered: ['Delivered', [true, true, true, true]],
  }
  for (const [status, [label, done]] of Object.entries(expected)) {
    const v = view({ status, items: [] })
    assert.equal(v.statusLabel, label, status)
    assert.deepEqual(v.steps.map((s) => s.done), done, status)
  }
  assert.deepEqual(view({ status: 'packed', items: [] }).steps.map((s) => s.label), [T.stepPlaced, T.stepPaid, T.stepShipped, T.stepDelivered])
  assert.ok(!view({ status: 'packed', items: [] }).steps.some((s) => s.label === T.stepPacked))
})

test('T22 staff can walk an order to Delivered and the shopper dates follow the history', async () => {
  const { hold } = await h.product(10)
  const staff = await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: 'ops@example.org', password: 'Tq7#vLm9-Xe2!ops', role: 'finance' } })
  const user = signedIn({ ...staff, collection: 'users' })
  const order = await hold({})
  await p.update({ collection: 'orders', id: order.id, data: { status: 'paid', paidAt: new Date().toISOString() }, context: { stockHandled: true } })
  for (const status of ['packed', 'shipped', 'delivered']) {
    await p.update({ collection: 'orders', id: order.id, data: { status }, user, overrideAccess: false })
  }
  const done = await h.read(order.id)
  assert.equal(done.status, 'delivered')
  const v = view(done)
  assert.equal(v.statusLabel, 'Delivered')
  assert.ok(v.steps.every((s) => s.done && s.date), 'every step has a date')
})

test('T22 a step staff skipped takes the date of the next step reached', () => {
  const at = '2026-12-01T10:00:00.000Z'
  const v = view({ status: 'delivered', createdAt: '2026-11-28T10:00:00.000Z', items: [], statusHistory: [{ status: 'delivered', at }] })
  assert.equal(v.steps[2].date, at) // shipped was skipped
  assert.equal(v.steps[3].date, at)
})
