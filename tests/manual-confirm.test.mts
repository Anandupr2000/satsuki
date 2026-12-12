// T15c: manual payment confirmation ("Confirmed by"), automatic confirmation record, and shopper privacy.
// Run: node --import tsx --test tests/manual-confirm.test.mts   (uses its own throw-away SQLite file)
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'satsuki-manual-'))
process.env.DATABASE_URI = 'file:' + join(dir, 'test.db')
process.env.PAYLOAD_SECRET = 'test-secret-for-manual-confirm'
process.env.ORDER_LINK_SECRET = 'test-link-secret'
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef'
process.env.NODE_ENV = 'development'

const { getPayload } = await import('payload')
const config = (await import('../src/payload.config.ts')).default
const { reserveAndCreateOrder, releaseOrderStock } = await import('../src/lib/inventory.ts')
const { confirmPayment, newOrderNumber } = await import('../src/lib/orderFlow.ts')

let payload: any, product: any, staff: any, shopper: any, staffUser: any
const stock = async () => (await payload.findByID({ collection: 'products', id: product.id, depth: 0 })).stock
const getOrder = (id: number) => payload.findByID({ collection: 'orders', id, depth: 0 })
const setStock = (n: number) => payload.update({ collection: 'products', id: product.id, data: { stock: n } })

async function newOrder(qty: number) {
  const r: any = await reserveAndCreateOrder(payload, [{ id: product.id, variantId: 'base', quantity: qty }], (items, total) => ({
    orderNumber: newOrderNumber(), status: 'awaiting_payment', paymentMethod: 'stripe', items, total,
    stockReserved: true, expiresAt: new Date(Date.now() + 3_000_000).toISOString(),
  }))
  assert.ok(r.ok, 'order should be created')
  return r.order
}
const byStaff = (id: number, status: string) =>
  payload.update({ collection: 'orders', id, data: { status }, user: staffUser, overrideAccess: false, depth: 0 })
const fakeSession = (o: any) => ({
  id: 'cs_test_' + o.id, status: 'complete', payment_status: 'paid', amount_total: Math.round(o.total * 100), currency: 'inr',
  client_reference_id: String(o.id), metadata: { orderId: String(o.id), orderNumber: o.orderNumber },
  customer_details: { email: 'buyer@example.com', name: 'Buyer' },
}) as any

before(async () => {
  payload = await getPayload({ config })
  const media = await payload.create({ collection: 'media', data: { alt: 'x' }, filePath: resolve('public/satsuki-logo.png') } as any)
  product = await payload.create({ collection: 'products', data: { title: 'Test suit', status: 'published', price: 100, stock: 5, images: [media.id] } as any })
  staff = await payload.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: 'staff@x.com', password: 'Tq7#vLm9-Xe2!staff', role: 'admin' } as any })
  staffUser = { ...staff, collection: 'users' }
  shopper = await payload.create({ collection: 'customers', data: { email: 'shop@x.com', password: 'Tq7#vLm9-Xe2!shop', name: 'S', emailVerified: true } as any })
})
after(async () => { try { await payload?.destroy?.() } catch {} ; rmSync(dir, { recursive: true, force: true }) })

test('automatic confirmation records "automatic" and no staff member', async () => {
  await setStock(5)
  const o = await newOrder(1)
  assert.equal(await confirmPayment(payload, o.id, fakeSession(o)), 'paid')
  const d: any = await getOrder(o.id)
  assert.equal(d.status, 'paid'); assert.equal(d.confirmedVia, 'automatic'); assert.ok(d.confirmedAt); assert.ok(!d.confirmedBy)
})

test('manual confirm after the hold expired takes the stock once and records who and when', async () => {
  await setStock(5)
  const o = await newOrder(2)
  assert.equal(await stock(), 3)
  assert.equal(await releaseOrderStock(payload, o.id, { status: 'expired' }), true)
  assert.equal(await stock(), 5, 'expiry gives the stock back')
  await byStaff(o.id, 'paid')
  const d: any = await getOrder(o.id)
  assert.equal(d.status, 'paid'); assert.equal(await stock(), 3, 'stock is taken again, once')
  assert.equal(d.stockReserved, true)
  assert.equal(d.confirmedVia, 'manual'); assert.equal(d.confirmedBy, staff.id); assert.ok(d.confirmedAt)
  assert.ok(d.paidAt); assert.equal(d.amountPaid, 200)
  assert.equal(d.needsReview, true); assert.match(d.reviewNote, /No payment-provider record/)
})

test('confirming twice, or moving on to Packed, changes nothing more', async () => {
  await setStock(5)
  const o = await newOrder(2)
  await releaseOrderStock(payload, o.id, { status: 'expired' })
  await byStaff(o.id, 'paid')
  const first: any = await getOrder(o.id)
  const stockAfter = await stock()
  await byStaff(o.id, 'paid')
  await byStaff(o.id, 'packed')
  const later: any = await getOrder(o.id)
  assert.equal(await stock(), stockAfter, 'stock is not taken a second time')
  assert.equal(later.confirmedAt, first.confirmedAt); assert.equal(later.paidAt, first.paidAt)
  assert.equal(later.status, 'packed'); assert.equal(later.confirmedBy, staff.id)
})

test('manual confirm while the hold is still active does not take stock again', async () => {
  await setStock(5)
  const o = await newOrder(2)
  assert.equal(await stock(), 3)
  await byStaff(o.id, 'paid')
  assert.equal(await stock(), 3)
  const d: any = await getOrder(o.id)
  assert.equal(d.confirmedVia, 'manual'); assert.equal(d.stockReserved, true)
})

test('manual confirm with no stock left still confirms, but flags the order and takes nothing', async () => {
  await setStock(2)
  const o = await newOrder(2)
  await releaseOrderStock(payload, o.id, { status: 'expired' })
  await setStock(0)
  await byStaff(o.id, 'paid')
  const d: any = await getOrder(o.id)
  assert.equal(d.status, 'paid'); assert.equal(await stock(), 0)
  assert.equal(d.stockReserved, false); assert.equal(d.needsReview, true)
  assert.match(d.reviewNote, /Stock unavailable/)
})

test('a change made by server code (no staff member) is not recorded as a manual confirmation', async () => {
  await setStock(5)
  const o = await newOrder(1)
  await payload.update({ collection: 'orders', id: o.id, data: { status: 'paid' }, depth: 0 })
  const d: any = await getOrder(o.id)
  assert.ok(!d.confirmedVia && !d.confirmedBy)
})

test('a shopper cannot change an order status', async () => {
  await setStock(5)
  const o = await newOrder(1)
  await assert.rejects(() => payload.update({ collection: 'orders', id: o.id, data: { status: 'paid' },
    user: { ...shopper, collection: 'customers' }, overrideAccess: false, depth: 0 }))
  assert.equal((await getOrder(o.id) as any).status, 'awaiting_payment')
})

test('a shopper never receives the "Confirmed by" fields (or other internal fields)', async () => {
  await setStock(5)
  const o = await newOrder(1)
  await byStaff(o.id, 'paid')
  await payload.update({ collection: 'orders', id: o.id, data: { customer: shopper.id }, depth: 0 })
  const res: any = await payload.find({ collection: 'orders', user: { ...shopper, collection: 'customers' }, overrideAccess: false, depth: 0 })
  assert.ok(res.docs.length >= 1, 'the shopper can see their own order')
  const hidden = ['confirmedVia', 'confirmedBy', 'confirmedAt', 'needsReview', 'reviewNote', 'paymentMethod', 'amountPaid', 'stockReserved', 'expiresAt']
  for (const doc of res.docs) for (const k of hidden) assert.ok(!(k in doc), 'leaked: ' + k)
  const asStaff: any = await getOrder(o.id)
  assert.equal(asStaff.confirmedVia, 'manual')
})
