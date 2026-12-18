// B04C: the scheduler endpoint (what the Render cron job calls every minute) and the health probe.
// Run: node --import tsx --test --test-force-exit tests/scheduler.test.mts   (also with TEST_DATABASE_URI for PostgreSQL)
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const SECRET = randomUUID()
Object.assign(process.env, { RESEND_API_KEY: 'local-fixture' })
const { startHarness } = await import('./helpers/harness.mts')
const h = await startHarness()
const { p } = h
const { POST: cron } = await import('../src/app/store/cron/expire-orders/route.ts')
const { GET: health } = await import('../src/app/store/health/route.ts')

const mails: { to: string[]; subject: string; text: string }[] = []
const originalFetch = globalThis.fetch
globalThis.fetch = (async (_url: any, opts: any) => { mails.push(JSON.parse(String(opts.body))); return Response.json({ id: 'local' }) }) as any
after(async () => { globalThis.fetch = originalFetch; await h.stop() })
await p.updateGlobal({ slug: 'email-settings', data: { provider: 'resend', senderEmail: 'store@example.org' } })

const call = (auth?: string) => cron(new Request('http://localhost/store/cron/expire-orders', { method: 'POST', headers: auth ? { authorization: auth } : {} }))
const { hold } = await h.product(50)
// Overlapping runs are only meaningful (and only supported) on PostgreSQL: SQLite has one connection, so two operations
// that auto-open transactions at once can roll each other back. On SQLite the runs are made one after another.
const PG = !!process.env.TEST_DATABASE_URI
const runs = async (n: number) => PG ? Promise.all(Array.from({ length: n }, () => call('Bearer ' + SECRET))) : (async () => { const out = []; for (let i = 0; i < n; i++) out.push(await call('Bearer ' + SECRET)); return out })()

test('no CRON_SECRET configured: the scheduler endpoint is disabled (503)', async () => {
  delete process.env.CRON_SECRET
  assert.equal((await call('Bearer anything')).status, 503)
})

test('wrong or missing secret: 401; right secret: 200 with every job reported', async () => {
  process.env.CRON_SECRET = SECRET
  assert.equal((await call()).status, 401)
  assert.equal((await call('Bearer nope')).status, 401)
  assert.equal((await call('Basic ' + SECRET)).status, 401)
  const r = await call('Bearer ' + SECRET)
  assert.equal(r.status, 200)
  const body: any = await r.json()
  for (const k of ['checked', 'expired', 'failed', 'outbox', 'receipts', 'notificationsPurged', 'at']) assert.ok(k in body, k)
  assert.equal(r.headers.get('cache-control'), 'no-store')
})

test('expiry: an overdue unpaid order is expired once and its stock returns, even when two scheduler runs overlap', async () => {
  process.env.CRON_SECRET = SECRET
  const f = await h.product(10)
  const o = await f.hold({}, 2, -60_000) // hold already ended a minute ago
  assert.equal(await f.stockNow(), 8)
  const [a, b] = await runs(2)
  assert.ok(a.status < 500 && b.status < 500)
  assert.equal((await h.read(o.id) as any).status, 'expired')
  assert.equal(await f.stockNow(), 10, 'stock restored exactly once')
})

test('receipt safety net: a paid order whose receipt was never sent is picked up, and overlapping runs send exactly one email', async () => {
  process.env.CRON_SECRET = SECRET
  const buyer = `sched-${randomUUID().slice(0, 8)}@example.org`
  const o = await hold({ customerEmail: buyer }, 1)
  await p.update({ collection: 'orders', id: o.id, data: { status: 'paid', paidAt: new Date(Date.now() - 20 * 60_000).toISOString(), amountPaid: o.total }, context: { stockHandled: true } })
  await runs(3)
  assert.equal(mails.filter((m) => m.to.includes(buyer)).length, 1)
  await call('Bearer ' + SECRET)
  assert.equal(mails.filter((m) => m.to.includes(buyer)).length, 1, 'later runs do not resend')
})

test('health: ok with the database up, reveals nothing else', async () => {
  const r = await health()
  assert.equal(r.status, 200)
  assert.deepEqual(await r.json(), { ok: true })
})
