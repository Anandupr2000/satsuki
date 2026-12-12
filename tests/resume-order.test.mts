// T18: reopening an unfinished Stripe payment page (with a fake Stripe).
// Run: node --import tsx --test tests/resume-order.test.mts   (uses its own throw-away SQLite file)
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'satsuki-resume-'))
process.env.DATABASE_URI = 'file:' + join(dir, 'test.db')
process.env.PAYLOAD_SECRET = 'test-secret-for-resume'
process.env.ORDER_LINK_SECRET = 'test-link-secret'
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef'
process.env.NODE_ENV = 'development'

const { getPayload } = await import('payload')
const config = (await import('../src/payload.config.ts')).default
const { reserveAndCreateOrder, releaseOrderStock } = await import('../src/lib/inventory.ts')
const { newOrderNumber } = await import('../src/lib/orderFlow.ts')
const { addPending } = await import('../src/lib/pendingOrders.ts')
const { resumePayment } = await import('../src/lib/resumeOrder.ts')

let payload: any, product: any, alice: any
const future = (ms = 3_000_000) => Date.now() + ms
async function newOrder(extra: Record<string, any> = {}) {
  const r: any = await reserveAndCreateOrder(payload, [{ id: product.id, variantId: 'base', quantity: 1 }], (items, total) => ({
    orderNumber: newOrderNumber(), status: 'awaiting_payment', paymentMethod: 'stripe', items, total,
    stockReserved: true, expiresAt: new Date(future()).toISOString(), ...extra,
  }))
  assert.ok(r.ok); return r.order
}
// A fake Stripe that records how often it is asked.
function fakeStripe(session: any | Error) {
  const calls: string[] = []
  return { calls, checkout: { sessions: { retrieve: async (id: string) => { calls.push(id); if (session instanceof Error) throw session; return session } } } }
}
const sessionFor = (o: any, over: Record<string, any> = {}) => ({
  id: o.stripeSessionId, status: 'open', payment_status: 'unpaid', url: 'https://checkout.stripe.com/c/pay/' + o.stripeSessionId,
  client_reference_id: String(o.id), metadata: { orderId: String(o.id), orderNumber: o.orderNumber }, ...over,
}) as any
const browser = (o: any) => ({ cookieValue: addPending(null, o.orderNumber, future()) })

before(async () => {
  payload = await getPayload({ config })
  const media = await payload.create({ collection: 'media', data: { alt: 'x' }, filePath: resolve('public/satsuki-logo.png') } as any)
  product = await payload.create({ collection: 'products', data: { title: 'Test suit', status: 'published', price: 100, stock: 100, images: [media.id] } as any })
  alice = await payload.create({ collection: 'customers', data: { email: 'alice@x.com', password: 'Tq7#vLm9-Xe2!alice', name: 'A', emailVerified: true } as any })
})
after(async () => { try { await payload?.destroy?.() } catch {} ; rmSync(dir, { recursive: true, force: true }) })

test('an open payment page is reopened', async () => {
  const o = await newOrder({ stripeSessionId: 'cs_test_open' })
  const stripe = fakeStripe(sessionFor(o))
  assert.deepEqual(await resumePayment(payload, stripe, browser(o), o.orderNumber), { kind: 'open', url: 'https://checkout.stripe.com/c/pay/cs_test_open' })
})
test('also works through the shopper\'s account on another device', async () => {
  const o = await newOrder({ stripeSessionId: 'cs_test_acct', startedByCustomer: alice.id })
  const r = await resumePayment(payload, fakeStripe(sessionFor(o)), { customerId: alice.id }, o.orderNumber)
  assert.equal(r.kind, 'open')
})
test('a payment page that has closed is reported as ended', async () => {
  const o = await newOrder({ stripeSessionId: 'cs_test_closed' })
  assert.deepEqual(await resumePayment(payload, fakeStripe(sessionFor(o, { status: 'expired' })), browser(o), o.orderNumber), { kind: 'ended' })
})
test('a payment that went through is sent to the thank-you page, even if still being processed', async () => {
  const o = await newOrder({ stripeSessionId: 'cs_test_paid' })
  for (const payment_status of ['paid', 'unpaid']) {
    assert.deepEqual(await resumePayment(payload, fakeStripe(sessionFor(o, { status: 'complete', payment_status })), browser(o), o.orderNumber),
      { kind: 'done', sessionId: 'cs_test_paid' })
  }
})
test('someone else\'s order, a made-up code or no code is "ended" and Stripe is not even asked', async () => {
  const mine = await newOrder({ stripeSessionId: 'cs_test_mine' })
  const theirs = await newOrder({ stripeSessionId: 'cs_test_theirs' })
  const stripe = fakeStripe(sessionFor(theirs))
  assert.deepEqual(await resumePayment(payload, stripe, browser(mine), theirs.orderNumber), { kind: 'ended' })
  assert.deepEqual(await resumePayment(payload, stripe, { cookieValue: theirs.orderNumber + ':999999999999999.abc' }, theirs.orderNumber), { kind: 'ended' })
  assert.deepEqual(await resumePayment(payload, stripe, {}, theirs.orderNumber), { kind: 'ended' })
  assert.deepEqual(await resumePayment(payload, stripe, { customerId: alice.id }, theirs.orderNumber), { kind: 'ended' })
  assert.equal(stripe.calls.length, 0)
})
test('an order that is finished, expired or cancelled cannot be resumed', async () => {
  const paid = await newOrder({ stripeSessionId: 'cs_test_p1' })
  await payload.update({ collection: 'orders', id: paid.id, data: { status: 'paid' }, context: { stockHandled: true } })
  const expired = await newOrder({ stripeSessionId: 'cs_test_p2' })
  await releaseOrderStock(payload, expired.id, { status: 'expired' })
  const stripe = fakeStripe(sessionFor(paid))
  for (const o of [paid, expired]) assert.deepEqual(await resumePayment(payload, stripe, browser(o), o.orderNumber), { kind: 'ended' })
  assert.equal(stripe.calls.length, 0)
})
test('a Stripe page that belongs to a different order is never opened', async () => {
  const a = await newOrder({ stripeSessionId: 'cs_test_x1' }); const b = await newOrder({ stripeSessionId: 'cs_test_x2' })
  assert.deepEqual(await resumePayment(payload, fakeStripe(sessionFor(b)), browser(a), a.orderNumber), { kind: 'ended' })
})
test('when it cannot tell right now it says "retry" (no page saved yet, Stripe down, no link)', async () => {
  const noPage = await newOrder()
  assert.deepEqual(await resumePayment(payload, fakeStripe(new Error('x')), browser(noPage), noPage.orderNumber), { kind: 'retry' })
  const o = await newOrder({ stripeSessionId: 'cs_test_down' })
  assert.deepEqual(await resumePayment(payload, fakeStripe(new Error('network')), browser(o), o.orderNumber), { kind: 'retry' })
  assert.deepEqual(await resumePayment(payload, fakeStripe(sessionFor(o, { url: null })), browser(o), o.orderNumber), { kind: 'retry' })
  assert.deepEqual(await resumePayment(payload, fakeStripe(sessionFor(o, { url: 'http://evil.example/x' })), browser(o), o.orderNumber), { kind: 'retry' }, 'only https links are followed')
})

test('each result sends the shopper to the right place', async () => {
  const { resumeTarget } = await import('../src/lib/resumeOrder.ts')
  assert.deepEqual(resumeTarget({ kind: 'open', url: 'https://checkout.stripe.com/x' }), { external: 'https://checkout.stripe.com/x' })
  assert.deepEqual(resumeTarget({ kind: 'done', sessionId: 'cs_test_1' }), { path: '/order-complete?session_id=cs_test_1' })
  assert.deepEqual(resumeTarget({ kind: 'ended' }), { path: '/cart?payment=ended' })
  assert.deepEqual(resumeTarget({ kind: 'retry' }), { path: '/cart?payment=retry' })
  assert.deepEqual(resumeTarget({ kind: 'done', sessionId: 'a&b=c' }), { path: '/order-complete?session_id=a%26b%3Dc' }, 'ids are encoded')
})
