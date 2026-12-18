// Shared set-up for the T21+ tests: a throw-away SQLite file, the real Payload config, small order helpers.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'

export async function startHarness() {
  const dir = mkdtempSync('.satsuki-test-')
  // B04C: TEST_DATABASE_URI runs the suite on a DISPOSABLE Postgres. It is wiped (migrateFresh) on start, so only
  // a localhost database whose name contains "test" is accepted.
  const pg = process.env.TEST_DATABASE_URI
  if (pg && !/^postgres(ql)?:\/\/[^/]*@(localhost|127\.0\.0\.1)(:\d+)?\/[^/?]*test/.test(pg)) throw new Error('TEST_DATABASE_URI must be a localhost database with "test" in its name')
  Object.assign(process.env, {
    DATABASE_URI: pg ?? 'file:./' + dir + '/test.db',
    PAYLOAD_SECRET: randomUUID(),
    ORDER_LINK_SECRET: 'test-link-secret',
    ENCRYPTION_KEY: '0123456789abcdef'.repeat(4), // 64 hex characters = 32 bytes, as lib/crypto.ts requires
    NODE_ENV: 'development',
    PAYLOAD_DROP_DATABASE: 'false',
    PAYLOAD_MIGRATING: 'false',
    NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
  })
  const { getPayload } = await import('payload')
  const { default: config } = await import('../../src/payload.config.ts')
  const inv = await import('../../src/lib/inventory.ts')
  const flow = await import('../../src/lib/orderFlow.ts')
  const p: any = await getPayload({ config })
  if (pg) await p.db.migrateFresh({ forceAcceptWarning: true })

  async function product(stock = 10) {
    const prod: any = await p.create({ collection: 'products', data: { title: 'Test ' + randomUUID(), price: 120, status: 'published', variants: [{ name: 'red', stock, hex: '#cc0000' }] } })
    const stockNow = async () => (await p.findByID({ collection: 'products', id: prod.id, depth: 0 })).variants[0].stock as number
    const hold = async (extra: Record<string, any> = {}, quantity = 2, expiresInMs = 3_600_000) => {
      const r: any = await inv.reserveAndCreateOrder(p, [{ id: prod.id, variantId: prod.variants[0].id, quantity }], (items, total) => ({
        orderNumber: flow.newOrderNumber(), items, total, stockReserved: true, status: 'awaiting_payment', paymentMethod: 'stripe',
        expiresAt: new Date(Date.now() + expiresInMs).toISOString(), customerEmail: 'buyer@example.org', customerName: 'Asha Menon', ...extra,
      }))
      assert.ok(r.ok)
      return r.order
    }
    return { prod, stockNow, hold }
  }
  const read = (id: number) => p.findByID({ collection: 'orders', id, depth: 0 })
  const stop = async () => { try { await p.destroy() } catch {} ; rmSync(dir, { recursive: true, force: true }) }
  return { p, product, read, stop, inv, flow }
}

/** A fake Stripe for expiry: the checkout page is still open (or already closed). */
export function fakeStripe(order: any, opts: { status?: string; payment_status?: string } = {}) {
  const calls = { retrieve: 0, expire: 0 }
  const base = () => ({ id: order.stripeSessionId, status: opts.status ?? 'open', payment_status: opts.payment_status ?? 'unpaid',
    client_reference_id: String(order.id), metadata: { orderId: String(order.id), orderNumber: order.orderNumber } })
  return {
    calls,
    checkout: { sessions: {
      retrieve: async () => { calls.retrieve++; return base() },
      expire: async () => { calls.expire++; return { ...base(), status: 'expired' } },
    } },
  } as any
}
