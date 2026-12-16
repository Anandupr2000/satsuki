// T38: staff notification centre. Run: node --import tsx --test tests/staff-notifications.test.mts
// Real RBAC engine and identity code; in-memory store. No database, no network.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { list, markAllRead, notify, purgeOld, setRead, NotifyError, TYPES } from '../src/lib/notify/core.ts'
import { staffNoticesFor } from '../src/lib/orderEvents.ts'
import { memoryNotify } from './helpers/memoryNotify.mts'

const staff = (id: number, role: string) => ({ id, collection: 'users', role, status: 'active', permissionVersion: 0 })
const SA = staff(1, 'superAdmin'), SM = staff(2, 'storeManager'), FM = staff(3, 'financeManager'), OM = staff(4, 'orderManager'), CM = staff(5, 'contentManager')
const shopper = { id: 9, collection: 'customers', email: 'x@y.z' }
const code = async (p: Promise<unknown>) => { try { await p; return 'ok' } catch (e) { return e instanceof NotifyError ? `${e.status}:${e.code}` : 'other' } }
const seed = async (s = memoryNotify()) => {
  await notify(s, { type: 'upi_reference_submitted', dedupeKey: 'a', orderId: 1, orderNumber: 'SAT-1' })
  await notify(s, { type: 'order_needs_review', dedupeKey: 'b', orderId: 2, orderNumber: 'SAT-2' })
  await notify(s, { type: 'email_delivery_failed', dedupeKey: 'c', orderId: 3, meta: { emailKind: 'order-status', state: 'exhausted' } })
  return s
}

test('1 authorised staff can list; fixed safe titles come back, no stored free text', async () => {
  const r = await list(await seed(), SA); assert.equal(r.totalDocs, 3)
  assert.ok(r.docs.every((d) => d.title && d.message && !('meta' in d)))
})
test('2/11 visitors, shoppers, inactive and role-less accounts are refused', async () => {
  const s = await seed()
  for (const u of [null, undefined, shopper, { ...SA, status: 'inactive' }, { id: 8, collection: 'users' }, { ...SA, collection: 'customers' }]) assert.match(await code(list(s, u)), /^401:/)
  assert.match(await code(setRead(s, shopper, '1', true)), /^401:/)
  assert.match(await code(markAllRead(s, shopper)), /^401:/)
})
test('10 restricted types are hidden from roles without the permission (list, filter, read, and by id)', async () => {
  const s = await seed()
  // orderManager has orders.read but not payments.read (see registry): sees review + email failures, never UPI items
  const om = await list(s, OM); assert.ok(om.docs.every((d) => TYPES[d.type as keyof typeof TYPES].permission === 'orders.read'))
  assert.ok(om.docs.length < 3 || TYPES.upi_reference_submitted.permission === 'orders.read')
  const fm = await list(s, FM); assert.ok(fm.docs.some((d) => d.type === 'upi_reference_submitted'))
  assert.equal(await code(list(s, CM)), '403:FORBIDDEN')
})
test('3/4/5/14 read state is per staff member and reversible', async () => {
  const s = await seed()
  assert.deepEqual(await setRead(s, SA, '1', true), { id: '1', read: true })
  assert.equal((await list(s, SA)).docs.find((d) => d.id === 1)!.read, true)
  assert.equal((await list(s, SM)).docs.find((d) => d.id === 1)!.read, false, 'another staff member is unaffected')
  assert.equal((await list(s, SA, { unread: true })).totalDocs, 2)
  await setRead(s, SA, '1', false); assert.equal((await list(s, SA)).docs.find((d) => d.id === 1)!.read, false)
  assert.equal((await list(s, SM)).docs.find((d) => d.id === 1)!.read, false)
  await setRead(s, SA, '1', true); await setRead(s, SA, '1', true); assert.equal(s.reads.size, 1, 'marking twice stays one row')
})
test('mark all as read is scoped to the caller, what they can see, and the chosen type', async () => {
  const s = await seed()
  const r = await markAllRead(s, SA, 'order_needs_review'); assert.equal(r.marked, 1)
  assert.equal((await list(s, SA, { unread: true })).totalDocs, 2); assert.equal((await list(s, SM, { unread: true })).totalDocs, 3)
  assert.equal(await code(markAllRead(s, OM, 'upi_reference_submitted')), '400:INVALID_TYPE')
  await markAllRead(s, OM); assert.equal((await list(s, OM, { unread: true })).totalDocs, 0); assert.equal((await list(s, SA, { unread: true })).totalDocs, 2)
})
test('6 duplicate events create one notification', async () => {
  const s = memoryNotify()
  const r = await Promise.all([1, 2, 3].map(() => notify(s, { type: 'order_needs_review', dedupeKey: 'same', orderId: 1 })))
  assert.equal(s.docs.length, 1); assert.equal(r.filter((x) => x.created).length, 1)
  assert.equal(await code(notify(s, { type: 'nope' as any, dedupeKey: 'k' })), '400:INVALID_NOTIFICATION')
})
test('7/8 pagination and filtering', async () => {
  const s = memoryNotify(); for (let i = 0; i < 45; i++) await notify(s, { type: i % 3 ? 'order_needs_review' : 'email_delivery_failed', dedupeKey: 'k' + i, orderId: i })
  const p1 = await list(s, SA, { limit: 20 }), p3 = await list(s, SA, { limit: 20, page: 3 })
  assert.equal(p1.docs.length, 20); assert.equal(p1.totalPages, 3); assert.equal(p3.docs.length, 5); assert.ok(p1.docs[0].createdAt > p1.docs[19].createdAt, 'newest first')
  assert.equal((await list(s, SA, { type: 'email_delivery_failed' })).totalDocs, 15)
  assert.equal((await list(s, SA, { limit: 9999 })).limit, 50, 'page size is capped')
  assert.equal(await code(list(s, SA, { type: 'bogus' })), '400:INVALID_TYPE')
})
test('9 invalid notification ids are rejected; unknown and not-permitted look the same', async () => {
  const s = await seed()
  for (const bad of ['abc', '1; DROP', '-1', '', '1.5', {}, null, 'x'.repeat(50)]) assert.equal(await code(setRead(s, SA, bad as any, true)), '400:INVALID_ID', String(bad))
  assert.equal(await code(setRead(s, SA, '999', true)), '404:NOT_FOUND')
  assert.equal(await code(setRead(s, OM, '1', true)), '404:NOT_FOUND', 'UPI item is not revealed to a role without payments.read')
})
test('12 creating notifications cannot change an order (it only ever receives a copy)', async () => {
  const before = { id: 1, status: 'awaiting_payment', paymentMethod: 'upi_qr', upiAttempts: 0 }, after = { ...before, upiReference: 'UTR9', upiAttempts: 1 }
  const frozen = JSON.stringify(after); const s = memoryNotify()
  for (const n of staffNoticesFor(before, after)) await notify(s, { type: n.type, dedupeKey: n.dedupeKey, orderId: n.orderId, orderNumber: n.orderNumber })
  assert.equal(JSON.stringify(after), frozen); assert.equal(s.docs.length, 1)
})
test('UPI events report arrival only and are keyed per submission', () => {
  const b = { id: 1, orderNumber: 'SAT-1', status: 'awaiting_payment', paymentMethod: 'upi_qr', upiAttempts: 0 }
  const a = staffNoticesFor(b, { ...b, upiReference: 'UTR1', upiAttempts: 1, upiProof: 5 })
  assert.deepEqual(a.map((x) => x.type).sort(), ['upi_proof_uploaded', 'upi_reference_submitted'])
  assert.equal(staffNoticesFor({ ...b, upiAttempts: 1, upiReference: 'UTR1' }, { ...b, upiAttempts: 1, upiReference: 'UTR1', customerPhone: '1' }).length, 0, 'unrelated save')
  assert.equal(staffNoticesFor(b, { ...b, needsReview: true, reviewNote: 'Amount differs' })[0].type, 'order_needs_review')
})
test('13 nothing sensitive is stored or returned: no UTR, proof, links, tokens or customer data', async () => {
  const s = await seed(); const dump = JSON.stringify(s.docs) + JSON.stringify(await list(s, SA))
  for (const bad of ['UTR', 'http', 'token', '@', 'screenshot-', 'reviewNote']) assert.ok(!dump.includes(bad), bad)
  const noisy = memoryNotify(); await notify(noisy, { type: 'email_delivery_failed', dedupeKey: 'z', meta: { to: 'a@b.co', emailKind: 'x'.repeat(200), 'bad key!': 'v' } })
  assert.deepEqual(Object.keys(noisy.docs[0].meta!).sort(), ['emailKind', 'to']); assert.equal(noisy.docs[0].meta!.emailKind.length, 40)
})
test('retention: old notifications are purged', async () => {
  const s = await seed(); const n = await purgeOld(s, new Date('2027-06-01')); assert.equal(n, 3); assert.equal(s.docs.length, 0)
})
