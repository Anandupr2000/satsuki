// T37: customer order-status notifications (event rules + outbox delivery). Run: node --import tsx --test tests/order-notifications.test.mts
// Pure: event detection, in-memory outbox, fake mail provider. The Orders hook only calls these functions.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { customerNoticeFor, shippingDetails } from '../src/lib/orderEvents.ts'
import { enqueue, processDue, type Deps } from '../src/lib/delivery/core.ts'
import { memoryOutbox } from './helpers/memoryOutbox.mts'
import { EMAIL_DEFAULTS } from '../src/lib/emailTemplates.ts'

const stripe = (o: any = {}) => ({ id: 7, orderNumber: 'SAT-7', customerEmail: 'a@example.com', paymentMethod: 'stripe', status: 'awaiting_payment', statusHistory: [{ status: 'awaiting_payment' }], ...o })
const paidStripe = (status: string, o: any = {}) => stripe({ status, paidAt: '2026-12-01', statusHistory: [{ status: 'awaiting_payment' }, { status: 'paid' }, ...(status === 'paid' ? [] : [{ status }])], ...o })
const upi = (o: any = {}) => stripe({ paymentMethod: 'upi_qr', ...o })
const run = async (before: any, after: any, s = memoryOutbox()) => { const n = customerNoticeFor(before, after); if (n) await enqueue(s, { kind: 'order-status', eventId: n.eventId, to: n.to, ref: { orderId: after.id, event: n.event } }); return { n, s } }

test('1 approved transitions notify: shipped, delivered, cancelled-after-paid, refunded', () => {
  assert.equal(customerNoticeFor(paidStripe('packed'), paidStripe('shipped'))?.event, 'shipped')
  assert.equal(customerNoticeFor(paidStripe('shipped'), paidStripe('delivered'))?.event, 'delivered')
  assert.equal(customerNoticeFor(paidStripe('paid'), paidStripe('cancelled'))?.event, 'cancelled')
  assert.equal(customerNoticeFor(paidStripe('paid'), paidStripe('refunded'))?.event, 'refunded')
})

test('2/3 unrelated update and repeated saves of the same status produce nothing', () => {
  const o = paidStripe('shipped')
  assert.equal(customerNoticeFor(o, { ...o, customerPhone: '1' }), null)
  assert.equal(customerNoticeFor(o, o), null)
  assert.equal(customerNoticeFor(undefined, o), null, 'creation is not a transition')
})

test('not emailed: paid receipt is the payment notice, packed is internal, expired/failed never paid', () => {
  assert.equal(customerNoticeFor(stripe(), paidStripe('paid')), null)
  assert.equal(customerNoticeFor(paidStripe('paid'), paidStripe('packed')), null)
  assert.equal(customerNoticeFor(stripe(), stripe({ status: 'expired' })), null)
  assert.equal(customerNoticeFor(stripe(), stripe({ status: 'payment_failed' })), null)
})

test('5 nothing before confirmed payment, including cancelling an unpaid order', () => {
  assert.equal(customerNoticeFor(stripe(), stripe({ status: 'cancelled', statusHistory: [{ status: 'awaiting_payment' }, { status: 'cancelled' }] })), null)
  assert.equal(customerNoticeFor(stripe(), stripe({ status: 'shipped' })), null, 'shipped without any payment evidence')
})

test('4/12 a duplicate webhook or a retried send never creates a second email for the same event', async () => {
  const before = paidStripe('packed'), after = paidStripe('shipped'); const s = memoryOutbox(); let sent = 0
  await run(before, after, s); await run(before, after, s); await run(before, after, s)   // same event replayed
  assert.equal(s.rows.size, 1)
  const d: Deps = { store: s, render: async () => ({ subject: 's', text: 't', html: 'h' }), send: async () => (++sent < 2 ? { ok: false, error: 'HTTP 503', failure: 'transient' } : { ok: true }), now: () => new Date('2026-12-16T10:00:00Z') }
  await processDue(d); await processDue({ ...d, now: () => new Date('2026-12-16T11:00:00Z') }); await run(before, after, s)
  await processDue({ ...d, now: () => new Date('2026-12-17T11:00:00Z') })
  assert.equal(sent, 2, 'one failed attempt + one accepted attempt, nothing more')
})

test('6/7 UPI: reference or screenshot submission never produces a payment email (no status change, no paid evidence)', () => {
  const before = upi(), after = upi({ upiReference: 'UTR123', upiAttempts: 1, upiProof: 5 })
  assert.equal(customerNoticeFor(before, after), null)
  // even if something wrongly moved the status without staff confirmation, no customer email is allowed
  assert.equal(customerNoticeFor(before, upi({ status: 'shipped', paidAt: '2026-12-01' })), null)
  assert.equal(customerNoticeFor(upi(), upi({ status: 'cancelled' })), null)
})

test('8/9 UPI staff-confirmed order is eligible, and repeated confirmation or saves add nothing', async () => {
  const confirmed = (status: string) => upi({ status, paidAt: '2026-12-01', confirmedVia: 'manual', statusHistory: [{ status: 'awaiting_payment' }, { status: 'paid' }, { status }] })
  const { n, s } = await run(confirmed('paid'), confirmed('shipped')); assert.equal(n?.event, 'shipped')
  await run(confirmed('paid'), confirmed('shipped'), s); assert.equal(s.rows.size, 1)
  assert.equal(customerNoticeFor(confirmed('paid'), confirmed('paid')), null, 'confirming twice changes nothing')
})

test('10 cancellation and refund follow the policy: only after payment, once each', async () => {
  const s = memoryOutbox()
  await run(paidStripe('paid'), paidStripe('cancelled'), s); await run(paidStripe('paid'), paidStripe('cancelled'), s)
  await run(paidStripe('cancelled'), paidStripe('refunded'), s)
  assert.deepEqual([...s.rows.values()].map((r: any) => r.ref.event).sort(), ['cancelled', 'refunded'])
})

test('11 failed email delivery has no way to touch the order (the pipeline only receives ids and returns a state)', async () => {
  const order = paidStripe('shipped'); const snapshot = JSON.stringify(order); const s = memoryOutbox()
  await run(paidStripe('packed'), order, s)
  await processDue({ store: s, render: async () => ({ subject: 's', text: 't', html: 'h' }), send: async () => ({ ok: false, error: 'bad', failure: 'permanent' }) })
  assert.equal(JSON.stringify(order), snapshot); assert.equal([...s.rows.values()][0].state, 'failed')
})

test('13/14 templates expose no internal data and invent no shipping details', () => {
  const all = JSON.stringify(EMAIL_DEFAULTS.orderStatus)
  for (const bad of ['reviewNote', 'staff', 'upiReference', 'UTR', 'amountPaid', 'confirmedBy', 'internal']) assert.ok(!all.includes(bad), bad)
  assert.equal(shippingDetails({}), '', 'nothing typed by staff => nothing shown')
  assert.equal(shippingDetails({ courierName: 'BlueDart' }), 'Courier: BlueDart\n\n')
  assert.ok(!/javascript:/i.test(shippingDetails({ trackingUrl: 'javascript:alert(1)' })), 'only http(s) links')
  assert.ok(!/(arriv|deliver(y)? (date|by)|within \d|business days|days)/i.test(EMAIL_DEFAULTS.orderStatus.shipped.body), 'no invented dates')
})
