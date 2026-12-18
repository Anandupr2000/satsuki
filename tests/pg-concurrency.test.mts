// B04C: correctness under REAL concurrency on PostgreSQL. On Postgres there is no in-process lock, so every guarantee
// below comes from the database (row locks, SKIP LOCKED, single-use updates). Skipped on SQLite.
// Run: TEST_DATABASE_URI=postgres://…@localhost:5432/…test node --import tsx --test --test-force-exit tests/pg-concurrency.test.mts
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { startHarness } from './helpers/harness.mts'

const PG = !!process.env.TEST_DATABASE_URI
const h = await startHarness()
const { p } = h
after(async () => { await h.stop() })
const skip = PG ? false : 'needs TEST_DATABASE_URI (PostgreSQL)'
const inv = await import('../src/lib/inventory.ts')
const { payloadOutbox } = await import('../src/lib/delivery/payloadStore.ts')
const tok = await import('../src/lib/setupTokens.ts')
const flow = await import('../src/lib/orderFlow.ts')

test('no in-process lock on Postgres', { skip }, () => {
  let overlap = 0, max = 0
  const run = () => inv.withStockLock(async () => { overlap++; max = Math.max(max, overlap); await new Promise((r) => setTimeout(r, 20)); overlap-- })
  return Promise.all([run(), run(), run()]).then(() => assert.ok(max > 1, 'the queue is gone: correctness is the database\'s job'))
})

test('stock: 12 simultaneous checkouts for 3 units sell exactly 3, never below zero', { skip }, async () => {
  const f = await h.product(3)
  const tryBuy = () => inv.reserveAndCreateOrder(p, [{ id: f.prod.id, variantId: f.prod.variants[0].id, quantity: 1 }], (items, total) => ({
    orderNumber: flow.newOrderNumber(), items, total, stockReserved: true, status: 'awaiting_payment', paymentMethod: 'stripe',
    expiresAt: new Date(Date.now() + 3600_000).toISOString(), customerEmail: 'b@example.org', customerName: 'B',
  })).catch(() => ({ ok: false }) as any)
  const results = await Promise.all(Array.from({ length: 12 }, tryBuy))
  assert.equal(results.filter((r: any) => r.ok).length, 3)
  assert.equal(await f.stockNow(), 0)
})

test('release: 8 simultaneous releases of one order give the stock back exactly once', { skip }, async () => {
  const f = await h.product(10)
  const order = await f.hold({}, 2)
  assert.equal(await f.stockNow(), 8)
  const results = await Promise.all(Array.from({ length: 8 }, () => inv.releaseOrderStock(p, order.id, { status: 'cancelled' }).catch(() => false)))
  assert.equal(results.filter(Boolean).length, 1)
  assert.equal(await f.stockNow(), 10)
})

test('setup code: 6 simultaneous uses, exactly one wins', { skip }, async () => {
  const c: any = await p.create({ collection: 'customers', data: { email: `c-${randomUUID()}@example.org`, password: 'Tq7#vLm9-Xe2!ok', emailVerified: false } as any })
  const f = await h.product(5); const o = await f.hold({}, 1)
  const { token } = await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: c.id, orderId: o.id })
  const results = await Promise.all(Array.from({ length: 6 }, () => tok.consumeSetupToken(p, 'email_setup', token, { customerId: c.id, orderId: o.id }).catch(() => null)))
  assert.equal(results.filter(Boolean).length, 1)
})

test('outbox: 5 workers claiming at once never share a row, and together take every due row', { skip }, async () => {
  const store = payloadOutbox(p)
  const ids: any[] = []
  for (let i = 0; i < 20; i++) ids.push((await store.insertIfAbsent({ idempotencyKey: `k-${randomUUID()}`, kind: 'test', to: 'x@example.org', ref: {}, nextAttemptAt: new Date(Date.now() - 1000).toISOString() })).row.id)
  const batches = await Promise.all(Array.from({ length: 5 }, (_, i) => store.claimDue(new Date(), 8, 60_000, `tok-${i}`)))
  const claimed = batches.flat().map((r) => r.id)
  assert.equal(new Set(claimed).size, claimed.length, 'no row claimed twice')
  assert.ok(ids.every((id) => claimed.includes(id)), 'all due rows were claimed')
  assert.ok(batches.flat().every((r) => r.attempts === 1 && r.recovered === false))
})
