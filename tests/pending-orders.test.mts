// T16: unfinished-order codes (cookie), the account link, and what a shopper can learn from them.
// Run: node --import tsx --test tests/pending-orders.test.mts   (uses its own throw-away SQLite file)
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'satsuki-pending-'))
process.env.DATABASE_URI = 'file:' + join(dir, 'test.db')
process.env.PAYLOAD_SECRET = 'test-secret-for-pending'
process.env.ORDER_LINK_SECRET = 'test-link-secret'
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef'
process.env.NODE_ENV = 'development'

const { getPayload } = await import('payload')
const config = (await import('../src/payload.config.ts')).default
const { reserveAndCreateOrder, releaseOrderStock } = await import('../src/lib/inventory.ts')
const { newOrderNumber } = await import('../src/lib/orderFlow.ts')
const P = await import('../src/lib/pendingOrders.ts')

let payload: any, product: any, alice: any, bob: any
const future = (ms = 3_000_000) => Date.now() + ms
const setStock = (n: number) => payload.update({ collection: 'products', id: product.id, data: { stock: n } })
async function newOrder(extra: Record<string, any> = {}, qty = 1) {
  const r: any = await reserveAndCreateOrder(payload, [{ id: product.id, variantId: 'base', quantity: qty }], (items, total) => ({
    orderNumber: newOrderNumber(), status: 'awaiting_payment', paymentMethod: 'stripe', items, total,
    stockReserved: true, expiresAt: new Date(future()).toISOString(), ...extra,
  }))
  assert.ok(r.ok); return r.order
}

before(async () => {
  payload = await getPayload({ config })
  const media = await payload.create({ collection: 'media', data: { alt: 'x' }, filePath: resolve('public/satsuki-logo.png') } as any)
  product = await payload.create({ collection: 'products', data: { title: 'Test suit', status: 'published', price: 100, stock: 100, images: [media.id] } as any })
  alice = await payload.create({ collection: 'customers', data: { email: 'alice@x.com', password: 'Passw0rd!alice', name: 'A', emailVerified: true } as any })
  bob = await payload.create({ collection: 'customers', data: { email: 'bob@x.com', password: 'Passw0rd!bobby', name: 'B', emailVerified: true } as any })
})
after(async () => { try { await payload?.destroy?.() } catch {} ; rmSync(dir, { recursive: true, force: true }) })

// ---- the browser code ----
test('a code works for its own order and is read back', () => {
  const v = P.addPending(null, 'SAT-100-AAAA', future())
  assert.deepEqual(P.pendingOrderNumbers(v), ['SAT-100-AAAA'])
})
test('a code does not work for a different order, and tampering is rejected', () => {
  const v = P.addPending(null, 'SAT-100-AAAA', future())
  const token = v.split(':')[1]
  assert.deepEqual(P.pendingOrderNumbers(`SAT-200-BBBB:${token}`), [], 'borrowed code')
  assert.deepEqual(P.pendingOrderNumbers(v.slice(0, -2) + 'xx'), [], 'edited code')
  assert.deepEqual(P.pendingOrderNumbers('SAT-100-AAAA:123.abc'), [], 'made-up code')
})
test('an expired code and garbage are ignored', async () => {
  const v = P.addPending(null, 'SAT-100-AAAA', Date.now() - 1000)
  await new Promise((r) => setTimeout(r, 5))
  assert.deepEqual(P.pendingOrderNumbers(v), [])
  for (const junk of ['', null, undefined, '~~~', ':::', 'nonsense', 'SAT-1:', ':x', '<script>:1.2']) assert.deepEqual(P.pendingOrderNumbers(junk as any), [])
})
test('the list keeps the newest five, no duplicates, and drops dead codes when adding', async () => {
  let v: string | null = null
  for (let i = 1; i <= 7; i++) v = P.addPending(v, `SAT-${i}-X`, future())
  assert.deepEqual(P.pendingOrderNumbers(v), ['SAT-3-X', 'SAT-4-X', 'SAT-5-X', 'SAT-6-X', 'SAT-7-X'])
  v = P.addPending(v, 'SAT-5-X', future())
  assert.equal(P.pendingOrderNumbers(v).filter((n) => n === 'SAT-5-X').length, 1)
  const dead = P.addPending(null, 'SAT-9-DEAD', Date.now() - 1000)
  await new Promise((r) => setTimeout(r, 5))
  assert.deepEqual(P.pendingOrderNumbers(P.addPending(dead, 'SAT-10-LIVE', future())), ['SAT-10-LIVE'])
})
test('the cookie is private to the browser and lasts as long as the hold', () => {
  const c = P.pendingCookie('a=1; satsuki-pending=' + P.addPending(null, 'SAT-1-A', future()) + '; b=2', 'SAT-2-B', future(1_800_000), true)
  assert.equal(c.name, 'satsuki-pending')
  assert.equal(c.options.httpOnly, true); assert.equal(c.options.sameSite, 'lax'); assert.equal(c.options.path, '/'); assert.equal(c.options.secure, true)
  assert.ok(c.options.maxAge >= 1800 && c.options.maxAge <= 1900, 'about 30 minutes plus a minute')
  assert.deepEqual(P.pendingOrderNumbers(c.value), ['SAT-1-A', 'SAT-2-B'], 'keeps the earlier order and adds the new one')
  assert.equal(P.pendingCookie(null, 'SAT-3-C', future(), false).options.secure, false)
})

// ---- finding the orders ----
test('found by this browser, with only the order number, time left and whether it can be reopened', async () => {
  const o = await newOrder()
  const found = await P.findUnfinishedOrders(payload, { cookieValue: P.addPending(null, o.orderNumber, future()) })
  assert.equal(found.length, 1); assert.equal(found[0].orderNumber, o.orderNumber)
  assert.ok(found[0].secondsLeft > 2900 && found[0].secondsLeft <= 3000)
  assert.deepEqual(Object.keys(found[0]).sort(), ['expiresAt', 'orderNumber', 'resumable', 'secondsLeft'])
  assert.equal(found[0].resumable, false, 'no payment page saved on this order yet')
  await payload.update({ collection: 'orders', id: o.id, data: { stripeSessionId: 'cs_test_resume_' + o.id }, context: { stockHandled: true } })
  assert.equal((await P.findUnfinishedOrders(payload, { cookieValue: P.addPending(null, o.orderNumber, future()) }))[0].resumable, true)
})
test('found through the account on another device, and not for someone else', async () => {
  const o = await newOrder({ startedByCustomer: alice.id })
  const mine = await P.findUnfinishedOrders(payload, { customerId: alice.id })
  assert.ok(mine.some((x: any) => x.orderNumber === o.orderNumber))
  const theirs = await P.findUnfinishedOrders(payload, { customerId: bob.id })
  assert.ok(!theirs.some((x: any) => x.orderNumber === o.orderNumber))
  assert.deepEqual(await P.findUnfinishedOrders(payload, {}), [])
})
test('a made-up or borrowed browser code finds nothing', async () => {
  const o = await newOrder()
  const other = P.addPending(null, 'SAT-1-OTHER', future())
  assert.ok(!(await P.findUnfinishedOrders(payload, { cookieValue: other })).some((x: any) => x.orderNumber === o.orderNumber))
  const token = other.split(':')[1]
  assert.deepEqual(await P.findUnfinishedOrders(payload, { cookieValue: `${o.orderNumber}:${token}` }), [])
})
test('finished, expired, cancelled and past-hold orders are not offered', async () => {
  const paid = await newOrder({ startedByCustomer: bob.id })
  await payload.update({ collection: 'orders', id: paid.id, data: { status: 'paid' }, context: { stockHandled: true } })
  const expired = await newOrder({ startedByCustomer: bob.id })
  await releaseOrderStock(payload, expired.id, { status: 'expired' })
  const cancelled = await newOrder({ startedByCustomer: bob.id })
  await releaseOrderStock(payload, cancelled.id, { status: 'cancelled' })
  const late = await newOrder({ startedByCustomer: bob.id, expiresAt: new Date(Date.now() - 5000).toISOString() })
  const names = (await P.findUnfinishedOrders(payload, { customerId: bob.id })).map((x: any) => x.orderNumber)
  for (const o of [paid, expired, cancelled, late]) assert.ok(!names.includes(o.orderNumber), 'offered: ' + o.orderNumber)
})

// ---- privacy ----
test('the "started by" link does not give a shopper access to an unpaid order, and is never returned to them', async () => {
  const o = await newOrder({ startedByCustomer: alice.id })
  const res: any = await payload.find({ collection: 'orders', user: { ...alice, collection: 'customers' }, overrideAccess: false, depth: 0 })
  assert.ok(!res.docs.some((d: any) => d.orderNumber === o.orderNumber), 'unpaid order must stay invisible to the shopper')
  for (const d of res.docs) assert.ok(!('startedByCustomer' in d))
  const asStaff: any = await payload.findByID({ collection: 'orders', id: o.id, depth: 0 })
  assert.equal(asStaff.startedByCustomer, alice.id)
})
