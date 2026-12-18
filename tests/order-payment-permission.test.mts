// Only staff holding payments.confirmManual (Super Admin, Finance Manager) may turn a never-paid order into a paid one.
// Run: node --import tsx --test tests/order-payment-permission.test.mts
import { signedIn } from './helpers/roleConfig.mts'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startHarness } from './helpers/harness.mts'

let h: Awaited<ReturnType<typeof startHarness>>
const staff: Record<string, any> = {}
const ROLES = ['superAdmin', 'storeManager', 'financeManager', 'orderManager', 'contentManager']

before(async () => {
  h = await startHarness()
  for (const role of ROLES) {
    const u = await h.p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: `${role}@x.com`, password: 'Tq7#vLm9-Xe2!staff', role } as any })
    staff[role] = signedIn({ ...u, collection: 'users' })
  }
})
after(async () => { await h.stop() })

const as = (role: string, id: number, data: Record<string, unknown>) =>
  h.p.update({ collection: 'orders', id, data, user: staff[role], overrideAccess: false, depth: 0 })
const held = async () => { const { hold, stockNow } = await h.product(10); return { order: await hold(), stockNow } }
const unpaid = async (id: number) => {
  const d: any = await h.read(id)
  assert.equal(d.status, 'awaiting_payment'); assert.ok(!d.paidAt); assert.ok(!d.confirmedVia); assert.ok(!d.amountPaid)
}

for (const role of ['storeManager', 'orderManager', 'contentManager']) {
  test(`${role} cannot mark a never-paid order as paid, packed, shipped, delivered or refunded`, async () => {
    const { order, stockNow } = await held()
    for (const status of ['paid', 'packed', 'shipped', 'delivered', 'refunded']) await assert.rejects(as(role, order.id, { status }))
    await unpaid(order.id); assert.equal(await stockNow(), 8)
  })
}

test('payment evidence cannot be written by any staff request', async () => {
  const { order } = await held()
  for (const role of ['orderManager', 'financeManager', 'superAdmin']) {
    await as(role, order.id, { paidAt: new Date().toISOString(), amountPaid: 240, confirmedVia: 'manual', stockReserved: false })
    await unpaid(order.id); assert.equal((await h.read(order.id) as any).stockReserved, true)
  }
  await assert.rejects(as('orderManager', order.id, { paidAt: new Date().toISOString(), status: 'paid' }))
  await unpaid(order.id)
})

for (const role of ['financeManager', 'superAdmin']) {
  test(`${role} can still confirm a payment by hand`, async () => {
    const { order, stockNow } = await held()
    await as(role, order.id, { status: 'paid' })
    const d: any = await h.read(order.id)
    assert.equal(d.status, 'paid'); assert.equal(d.confirmedVia, 'manual'); assert.equal(d.confirmedBy, staff[role].id); assert.ok(d.paidAt)
    assert.equal(await stockNow(), 8)
  })
}

test('an Order Manager still processes a paid order and cancels an unpaid one', async () => {
  const a = await held()
  await as('financeManager', a.order.id, { status: 'paid' })
  await as('orderManager', a.order.id, { status: 'packed' })
  assert.equal((await h.read(a.order.id) as any).status, 'packed')
  const b = await held()
  await as('orderManager', b.order.id, { status: 'cancelled' })
  assert.equal(await b.stockNow(), 10, 'stock goes back')
})

test('nobody can create an order that is already paid', async () => {
  const { order } = await held()
  const src: any = await h.read(order.id)
  const { id, createdAt, updatedAt, ...copy } = src
  const data = { ...copy, orderNumber: 'T-PAID-1', status: 'paid' }
  await assert.rejects(h.p.create({ collection: 'orders', data: data as any, user: staff.superAdmin, overrideAccess: false }), /cannot be created as paid/)
  assert.equal((await h.p.count({ collection: 'orders', where: { orderNumber: { equals: 'T-PAID-1' } } })).totalDocs, 0)
})
