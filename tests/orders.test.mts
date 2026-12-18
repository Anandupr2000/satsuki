import assert from 'node:assert/strict'
import { signedIn } from './helpers/roleConfig.mts'
import { after, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { DatabaseSync, backup } from 'node:sqlite'
import Stripe from 'stripe'

// Isolate every run before loading the config, even when a developer has a real .env.
const dir = mkdtempSync('.satsuki-test-')
const file = dir + '/test.db'
Object.assign(process.env, {
  DATABASE_URI: 'file:./' + file,
  PAYLOAD_SECRET: randomUUID(),
  NODE_ENV: 'development',
  PAYLOAD_DROP_DATABASE: 'false',
  PAYLOAD_MIGRATING: 'false',
  CRON_SECRET: randomUUID(),
  STRIPE_SECRET_KEY: 'sk_test_local_fixture',
  STRIPE_WEBHOOK_SECRET: 'whsec_' + randomUUID(),
  RESEND_API_KEY: 'local-fixture',
  NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
})
const { getPayload } = await import('payload')
const { default: config } = await import('../src/payload.config')
const { reserveAndCreateOrder, releaseOrderStock, mergeLines, planDeduct, planRestore } =
  await import('../src/lib/inventory')
const { newOrderNumber, expireStaleOrders, holdMinutes } = await import('../src/lib/orderFlow')
const { POST: webhook } = await import('../src/app/store/webhook/route')
const { POST: cron } = await import('../src/app/store/cron/expire-orders/route')
const { ACCOUNT_DEFAULTS } = await import('../src/lib/accountText')
const { toCustomerOrderView, shopperStatusLabel } = await import('../src/lib/orderView')
const p = await getPayload({ config })
const originalFetch = globalThis.fetch
after(async () => {
  globalThis.fetch = originalFetch
  await p.destroy()
  rmSync(dir, { recursive: true, force: true })
})
const shopper = await p.create({
  collection: 'customers',
  data: { email: 'shopper@example.org', password: randomUUID(), emailVerified: true },
})
const user = { ...shopper, collection: 'customers' } as const
const staff = await p.create({
  collection: 'users', context: { staffService: true, generatedSecret: true },
  data: { email: 'finance@example.org', password: randomUUID(), role: 'finance' },
})
const finance = signedIn({ ...staff, collection: 'users' } as const)
await p.updateGlobal({
  slug: 'email-settings',
  data: { provider: 'resend', senderEmail: 'store@example.org' },
})
const mails: string[] = []
globalThis.fetch = async (url, opts) => {
  assert.equal(url, 'https://api.resend.com/emails')
  mails.push(JSON.parse(String(opts?.body)).subject)
  return Response.json({ id: 'local' })
}
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!)
async function send(type: string, obj: any, valid = true) {
  const payload = JSON.stringify({ type: 'checkout.session.' + type, data: { object: obj } })
  const sig = stripe.webhooks.generateTestHeaderString({
    payload,
    secret: valid ? process.env.STRIPE_WEBHOOK_SECRET! : 'wrong',
  })
  const response = await webhook(
    new Request('http://localhost/store/webhook', {
      method: 'POST',
      body: payload,
      headers: { 'stripe-signature': sig },
    }),
  )
  assert.equal(response.status, valid ? 200 : 400)
}
const session = (o: any) => ({
  id: 'cs_' + o.id,
  metadata: { orderId: String(o.id), orderNumber: o.orderNumber, customer: String(shopper.id) },
  currency: 'inr',
  amount_total: o.total * 100,
  payment_status: 'paid',
  customer_details: { email: shopper.email, name: 'Test' },
  payment_intent: 'pi_' + o.id,
})
async function fixture(stock = 10) {
  const product = await p.create({
    collection: 'products',
    data: {
      title: 'Test ' + randomUUID(),
      price: 120,
      status: 'published',
      variants: [
        { name: 'red', stock, hex: '#cc0000' },
        { name: 'blue', stock: 1, hex: '#0011cc' },
      ],
    },
  })
  const id = product.id
  const stocks = async () =>
    (await p.findByID({ collection: 'products', id, depth: 0 })).variants!.map((v) => v.stock)
  const reserve = (quantity = 2, index = 0, number = newOrderNumber()) =>
    reserveAndCreateOrder(p, [{ id, variantId: product.variants![index].id!, quantity }], (items, total) => ({
      orderNumber: number,
      items,
      total,
      stockReserved: true,
      status: 'awaiting_payment',
      paymentMethod: 'stripe',
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
    }))
  const hold = async (quantity = 2) => {
    const result = await reserve(quantity)
    assert.ok(result.ok)
    return result.order
  }
  return { id, product, stocks, reserve, hold }
}
const read = (id: number) => p.findByID({ collection: 'orders', id, depth: 0 })
const cancel = (id: number) => p.update({ collection: 'orders', id, data: { status: 'cancelled' } })
const release = (id: number) => releaseOrderStock(p, id, { status: 'expired' })
test('01 reject malformed quantities, invalid IDs and empty bags', () => {
  for (const line of [
    null,
    [],
    [{ id: 0, quantity: 1 }],
    ...[0, -1, 1.5, Infinity, '2', 1000000].map((quantity) => [{ id: 1, quantity }]),
  ])
    assert.equal(mergeLines(line), null)
})
test('02 merge identical colours and preserve different colours', () => {
  assert.deepEqual(
    mergeLines([
      { id: 1, quantity: 2 },
      { id: 1, quantity: 3 },
      { id: 1, variantId: 'blue', quantity: 1 },
    ]),
    [
      { id: 1, variantId: 'base', quantity: 5 },
      { id: 1, variantId: 'blue', quantity: 1 },
    ],
  )
})
test('03 base stock and paise rounding are reversible without mutating input', async () => {
  const { product } = await fixture()
  const base = { ...product, variants: [], price: 13.25, stock: 4 }
  const lines = [{ id: base.id, quantity: 3, variantId: 'base' }]
  const result = planDeduct([base], lines)!
  assert.equal(result.total, 39.75)
  assert.equal(base.stock, 4)
  const item = result.changed.get(base.id)!
  assert.equal(item.stock, 1)
  assert.equal(planRestore([item], lines)!.changed.get(base.id)!.stock, 4)
  assert.equal(planDeduct([{ ...base, status: 'draft' }], lines), null)
})
test('04 one unavailable line rejects the complete reservation', async () => {
  const f = await fixture()
  const lines = f.product.variants!.map((v) => ({ id: f.id, variantId: v.id!, quantity: 2 }))
  const r = await reserveAndCreateOrder(p, lines, () => assert.fail('unexpected order'))
  assert.equal(r.ok, false)
  assert.deepEqual(await f.stocks(), [10, 1])
})
test('05 last unit goes to one concurrent checkout', async () => {
  const f = await fixture()
  const r = await Promise.all([f.reserve(1, 1), f.reserve(1, 1)])
  assert.equal(r.filter((x) => x.ok).length, 1)
  assert.deepEqual(await f.stocks(), [10, 0])
})
test('06 duplicate order number rolls the stock update back', async () => {
  const f = await fixture()
  const o = await f.hold()
  await assert.rejects(f.reserve(1, 0, o.orderNumber))
  assert.deepEqual(await f.stocks(), [8, 1])
})
test('07 parallel releases restore only once', async () => {
  const f = await fixture()
  const o = await f.hold()
  assert.deepEqual((await Promise.all([release(o.id), release(o.id)])).sort(), [false, true])
  assert.deepEqual(await f.stocks(), [10, 1])
  assert.ok((await read(o.id)).stockReleasedAt)
})
test('08 repeated staff cancellation releases an unpaid order once', async () => {
  const f = await fixture()
  const o = await f.hold()
  await cancel(o.id)
  await cancel(o.id)
  assert.deepEqual(await f.stocks(), [10, 1])
})
test('09 paid cancellation and out-of-order expiry keep stock deducted', async () => {
  const f = await fixture()
  const o = await f.hold(3)
  await send('completed', session(o))
  await cancel(o.id)
  await cancel(o.id)
  await send('expired', { ...session(o), payment_status: 'unpaid' })
  assert.deepEqual(await f.stocks(), [7, 1])
  assert.equal((await read(o.id)).status, 'cancelled')
})
test('10 late payment after expiry retakes stock once', async () => {
  const f = await fixture()
  const o = await f.hold()
  await send('expired', { ...session(o), payment_status: 'unpaid' })
  assert.deepEqual(await f.stocks(), [10, 1])
  await send('completed', session(o))
  await send('completed', session(o))
  assert.deepEqual(await f.stocks(), [8, 1])
  assert.equal((await read(o.id)).status, 'paid')
})
test('11 late payment when sold out flags review without overselling', async () => {
  const f = await fixture(2)
  const o = await f.hold()
  await release(o.id)
  await f.hold()
  await send('completed', session(o))
  const paid = await read(o.id)
  assert.equal(paid.needsReview, true)
  assert.equal(paid.stockReserved, false)
  assert.deepEqual(await f.stocks(), [0, 1])
})
test('12 expiry respects delayed payment, provider failure and confirmed closure', async (t) => {
  const f = await fixture()
  const o = await f.hold()
  await p.update({
    collection: 'orders',
    id: o.id,
    data: { stripeSessionId: session(o).id, expiresAt: new Date(0).toISOString() },
  })
  let status = 'complete'
  const mock = {
    checkout: {
      sessions: {
        retrieve: async () => {
          if (status === 'error') throw Error('simulated outage')
          return { ...session(o), status, payment_status: 'unpaid' }
        },
        expire: async () => ({ ...session(o), status: 'expired', payment_status: 'unpaid' }),
      },
    },
  } as unknown as Stripe
  assert.equal((await expireStaleOrders(p, mock)).expired, 0)
  status = 'error'
  const log = t.mock.method(console, 'error', () => {})
  assert.equal((await expireStaleOrders(p, mock)).failed, 1)
  log.mock.restore()
  assert.deepEqual(await f.stocks(), [8, 1])
  status = 'open'
  assert.equal((await expireStaleOrders(p, mock)).expired, 1)
  assert.equal((await expireStaleOrders(p, mock)).expired, 0)
  assert.deepEqual(await f.stocks(), [10, 1])
})
test('13 unpaid completion, parallel paid events, one account and one receipt', async () => {
  const f = await fixture()
  const o = await f.hold()
  const count = mails.length
  await send('completed', { ...session(o), payment_status: 'unpaid' })
  assert.equal((await read(o.id)).customer, null)
  assert.equal(mails.length, count)
  await Promise.all([send('async_payment_succeeded', session(o)), send('completed', session(o))])
  await send('completed', session(o))
  const paid = await read(o.id)
  assert.equal(paid.customer, shopper.id)
  assert.ok(paid.orderReceivedEmailAt)
  assert.equal(mails.length, count + 1)
})
test('14 failed payment releases once, amount mismatch on late success flags review', async () => {
  const f = await fixture()
  const o = await f.hold()
  for (let i = 0; i < 2; i++) await send('async_payment_failed', { ...session(o), payment_status: 'unpaid' })
  assert.deepEqual(await f.stocks(), [10, 1])
  await send('completed', { ...session(o), amount_total: 10 })
  assert.equal((await read(o.id)).needsReview, true)
  assert.deepEqual(await f.stocks(), [8, 1])
})
test('15 reject forged signatures and mismatched sessions', async () => {
  const f = await fixture()
  const o = await f.hold()
  await send('completed', session(o), false)
  await send('completed', { ...session(o), client_reference_id: 'wrong' })
  assert.equal((await read(o.id)).status, 'awaiting_payment')
})
test('16 owner-only reads hide internal fields, including nested variant IDs', async () => {
  const f = await fixture()
  const o = await f.hold()
  await send('completed', session(o))
  const visible = await p.findByID({ collection: 'orders', id: o.id, depth: 0, user, overrideAccess: false })
  for (const k of [
    'stockReserved',
    'stockReleasedAt',
    'expiresAt',
    'paymentResponse',
    'stripeSessionId',
    'stripePaymentIntentId',
    'amountPaid',
    'paymentMethod',
    'paidAt',
    'reviewNote',
    'needsReview',
    'statusHistory',
    'linkVersion',
    'orderReceivedEmailAt',
  ])
    assert.ok(!(k in visible), k)
  assert.ok(!('variantId' in visible.items[0]))
  assert.equal(
    (await p.find({ collection: 'orders', user: { ...user, id: 99999 }, overrideAccess: false })).totalDocs,
    0,
  )
  assert.ok(
    !(
      'paymentResponse' in
      (await p.findByID({ collection: 'orders', id: o.id, user: finance, overrideAccess: false }))
    ),
  )
})
test('17 finance cannot elevate role and shoppers cannot edit prices', async () => {
  const { id } = await fixture()
  await p.update({
    collection: 'users',
    id: staff.id,
    user: finance,
    overrideAccess: false,
    data: { role: 'admin', name: 'Finance' },
  })
  assert.equal((await p.findByID({ collection: 'users', id: staff.id })).role, 'finance')
  await assert.rejects(
    p.update({ collection: 'products', id, user, overrideAccess: false, data: { price: 0 } }),
  )
  assert.equal((await p.findByID({ collection: 'products', id })).price, 120)
})
test('18 shopper labels and item lines agree for nine statuses and an unknown value', () => {
  for (const [status, label] of Object.entries({
    awaiting_payment: 'Order placed, processing',
    paid: 'Order processed',
    packed: 'Order processed',
    shipped: 'Shipped',
    delivered: 'Delivered',
    expired: 'Cancelled',
    payment_failed: 'Cancelled',
    cancelled: 'Cancelled',
    refunded: 'Refunded',
    surprise: 'Order placed, processing',
  })) {
    const t = ACCOUNT_DEFAULTS.tracking
    const v = toCustomerOrderView({ status, items: [{ title: 'Red', price: 10, quantity: 2 }] }, t, {
      mask: true,
    })
    assert.equal(v.statusLabel, label)
    assert.equal(shopperStatusLabel(status, t), label)
    assert.equal(v.items.length, 1)
    assert.equal(v.steps.length, 4)
  }
})
test('19 cron authentication and hold bounds', async () => {
  assert.equal((await cron(new Request('http://localhost'))).status, 401)
  assert.equal(
    (
      await cron(
        new Request('http://localhost', { headers: { authorization: 'Bearer ' + process.env.CRON_SECRET } }),
      )
    ).status,
    200,
  )
  for (const [v, want] of [
    ['1', 31],
    ['1500', 1440],
    ['invalid', 35],
  ] as const) {
    process.env.ORDER_HOLD_MINUTES = v
    assert.equal(holdMinutes(), want)
  }
})
test('20 upgrade a partial legacy SQLite schema without altering its source', async () => {
  // Use a private snapshot. Never run the destructive fixture setup against the app database.
  const legacy = dir + '/legacy.db'
  const source = new DatabaseSync(file, { readOnly: true })
  try {
    await backup(source, legacy)
  } finally {
    source.close()
  }
  const db = new DatabaseSync(legacy)
  const counts = (conn: DatabaseSync) =>
    ['users', 'orders', 'orders_items', 'orders_status_history'].map(
      (name) => conn.prepare('SELECT count(*) AS n FROM ' + name).get()!.n,
    )
  const expected = counts(db)
  const before = db.prepare('SELECT id,order_number,status,total FROM orders ORDER BY id').all()
  try {
    db.exec('PRAGMA foreign_keys=OFF; BEGIN')
    const usersDDL = String(db.prepare("SELECT sql FROM sqlite_master WHERE name='users'").get()!.sql)
    const indexes = db
      .prepare("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name='users' AND sql IS NOT NULL")
      .all()
    // Make `role` nullable like the pre-RBAC legacy schema (with or without the old default of 'admin').
    db.exec(usersDDL.replace('`users`', '`old_users`').replace(/(`role` text[^,]*?) NOT NULL/, '$1'))
    db.exec(
      'INSERT INTO old_users SELECT * FROM users; DROP TABLE users; ALTER TABLE old_users RENAME TO users',
    )
    for (const index of indexes) db.exec(String(index.sql))
    db.exec(
      'ALTER TABLE orders DROP COLUMN needs_review; ALTER TABLE orders_items DROP COLUMN variant_id; CREATE TABLE __new_orders(id integer); COMMIT',
    )
    assert.equal(
      db.prepare("SELECT [notnull] AS required FROM pragma_table_info('users') WHERE name='role'").get()!
        .required,
      0,
    )
  } finally {
    db.close()
  }
  const original = readFileSync(legacy)
  const run = () =>
    spawnSync(process.execPath, ['--import', 'tsx', 'tests/fixtures/repair-local.mjs', legacy], {
      encoding: 'utf8',
      timeout: 60000,
    })
  const result = run()
  assert.equal(result.status, 0, result.stderr + result.stdout)
  assert.deepEqual(readFileSync(legacy), original)
  const fixed = new DatabaseSync(dir + '/satsuki-t3-t11.db', { readOnly: true })
  try {
    assert.deepEqual(counts(fixed), expected)
    assert.deepEqual(
      fixed.prepare('SELECT id,order_number,status,total FROM orders ORDER BY id').all(),
      before,
    )
    assert.equal(fixed.prepare('SELECT role FROM users WHERE id=?').get(staff.id)!.role, 'finance')
    assert.equal(
      fixed.prepare("SELECT count(*) n FROM sqlite_master WHERE name='users_updated_at_idx'").get()!.n,
      1,
    )
    // The repair copies the CURRENT schema's DDL. Since the staff-role work, users.role carries an admin.condition
    // (hideOnSetup in Users.ts), and Payload generates such a column without NOT NULL; the role is still required by
    // validation whenever the field is shown. So the repaired column is nullable, exactly like a freshly created database.
    assert.equal(
      fixed.prepare("SELECT [notnull] AS required FROM pragma_table_info('users') WHERE name='role'").get()!
        .required,
      0,
    )
    fixed.prepare('SELECT needs_review FROM orders').all()
    fixed.prepare('SELECT variant_id FROM orders_items').all()
    assert.equal(fixed.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
    assert.deepEqual(fixed.prepare('PRAGMA foreign_key_check').all(), [])
  } finally {
    fixed.close()
  }
  const repeat = run()
  assert.notEqual(repeat.status, 0)
  assert.match(repeat.stderr, /Output already exists/)
})