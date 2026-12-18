// PAY-01 integration tests (real Payload config + throw-away SQLite, fake Stripe signatures, no network).
// Run: node --import tsx --test tests/payments.test.mts
import { signedIn } from './helpers/roleConfig.mts'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import Stripe from 'stripe'

const LEGACY_SK = 'sk_test_legacy' + randomUUID().replace(/-/g, '').slice(0, 16)
const LEGACY_WH = 'whsec_legacy' + randomUUID().replace(/-/g, '').slice(0, 16)
Object.assign(process.env, { STRIPE_SECRET_KEY: LEGACY_SK, STRIPE_WEBHOOK_SECRET: LEGACY_WH, CRON_SECRET: randomUUID() })
const { startHarness, fakeStripe } = await import('./helpers/harness.mts')
const h = await startHarness()
const { p } = h
after(() => h.stop())
const { checkoutGate } = await import('../src/lib/payments/checkout.ts')
const server = await import('../src/lib/payments/server.ts')
const { importLegacyStripeEnv } = await import('../src/lib/payments/migrate.ts')
const { POST: webhook } = await import('../src/app/store/webhook/route.ts')
const { POST: checkout } = await import('../src/app/store/checkout/route.ts')
const { GET: methods } = await import('../src/app/store/payment-methods/route.ts')
const { expireStaleOrders } = await import('../src/lib/orderFlow.ts')

let REV_A = 0, REV_B = 0
const rnd = () => randomUUID().replace(/-/g, '').slice(0, 20)
const SK_A = 'sk_test_A' + rnd(), WH_A = 'whsec_A' + rnd()
const SK_B = 'sk_test_B' + rnd(), WH_B = 'whsec_B' + rnd()
const mk = async (role: string) => signedIn({ ...(await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: `${role}-${rnd()}@example.org`, password: 'Tq7#vLm9-Xe2!f' + rnd(), role } as any })), collection: 'users' as const })
const admin: any = await mk('admin')
const finance: any = await mk('finance')
const customer: any = { ...(await p.create({ collection: 'customers', data: { email: `c-${rnd()}@example.org`, password: randomUUID(), emailVerified: true } as any })), collection: 'customers' }
const save = (data: any) => (p as any).updateGlobal({ slug: 'payment-settings', data, user: admin, overrideAccess: false })
const settings = () => (p as any).findGlobal({ slug: 'payment-settings', depth: 0, overrideAccess: true })
const revisions = async (where: any = {}) => (await (p as any).find({ collection: 'payment-credentials', depth: 0, limit: 100, sort: 'createdAt', overrideAccess: true, where })).docs
const orderCount = async () => (await p.count({ collection: 'orders' })).totalDocs
const dbPath = process.env.DATABASE_URI!.replace(/^file:/, '')
const big = (_k: string, v: unknown) => (typeof v === 'bigint' ? String(v) : v)
/** True if `text` appears anywhere in the database (SQLite file or the Postgres test database). */
async function dbContains(text: string) {
  const pool = (p as any).db.pool
  if (pool) {
    const tables = (await pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema()`)).rows
    for (const t of tables) if (JSON.stringify((await pool.query(`SELECT * FROM "${t.table_name}"`)).rows, big).includes(text)) return true
    return false
  }
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as any[]) {
      if (JSON.stringify(db.prepare(`SELECT * FROM "${t.name}"`).all(), big).includes(text)) return true
    }
    return false
  } finally { db.close() }
}
const signer = new Stripe('sk_test_signer')
async function send(secret: string, session: any, o: { livemode?: boolean; type?: string } = {}) {
  const payload = JSON.stringify({ type: o.type ?? 'checkout.session.completed', livemode: o.livemode ?? false, data: { object: session } })
  const sig = signer.webhooks.generateTestHeaderString({ payload, secret })
  return (await webhook(new Request('http://localhost/store/webhook', { method: 'POST', body: payload, headers: { 'stripe-signature': sig } }))).status
}
const session = (o: any) => ({ id: o.stripeSessionId, metadata: { orderId: String(o.id), orderNumber: o.orderNumber }, currency: 'inr', amount_total: o.total * 100,
  payment_status: 'paid', customer_details: { email: 'buyer@example.org', name: 'Buyer' }, payment_intent: 'pi_' + o.id })
const order = async (extra: any = {}) => { const f = await h.product(10); return { f, o: await f.hold({ stripeSessionId: 'cs_test_' + rnd(), ...extra }) } }
const status = async (id: number) => (await h.read(id)).status

// ---------- access ----------
test('only administrators can read or change settings, revisions and audit; nobody can write revisions via the API', async () => {
  for (const user of [finance, customer, undefined]) {
    await assert.rejects((p as any).findGlobal({ slug: 'payment-settings', user, overrideAccess: false }))
    await assert.rejects((p as any).updateGlobal({ slug: 'payment-settings', data: { paymentsEnabled: false }, user, overrideAccess: false }))
    await assert.rejects((p as any).find({ collection: 'payment-credentials', user, overrideAccess: false }))
    await assert.rejects((p as any).find({ collection: 'payment-audit', user, overrideAccess: false }))
  }
  await (p as any).findGlobal({ slug: 'payment-settings', user: admin, overrideAccess: false })
  await assert.rejects((p as any).create({ collection: 'payment-credentials', data: { provider: 'stripe', mode: 'test' }, user: admin, overrideAccess: false }))
})

// ---------- credentials ----------
test('save Stripe test credentials: encrypted once, never readable, blank keeps, forged revision ignored', async () => {
  await save({ stripe: { mode: 'test', test: { secretKey: SK_A, webhookSecret: WH_A } } })
  const revs = await revisions()
  assert.equal(revs.length, 1)
  const withSecrets = await (p as any).findByID({ collection: 'payment-credentials', id: revs[0].id, depth: 0, overrideAccess: true, context: { readSecrets: true } })
  assert.match(withSecrets.secretKeyEnc, /^enc:v1:/)
  assert.ok(!withSecrets.secretKeyEnc.includes(SK_A))
  assert.equal(server.revisionSecrets(withSecrets).secretKey, SK_A)
  assert.equal(revs[0].secretKeyEnc, '') // default reads are blank
  const asAdmin = await (p as any).findByID({ collection: 'payment-credentials', id: revs[0].id, depth: 0, user: admin, overrideAccess: false })
  assert.equal(asAdmin.secretKeyEnc, ''); assert.equal(asAdmin.webhookSecretEnc, '')
  const g = await (p as any).findGlobal({ slug: 'payment-settings', user: admin, overrideAccess: false })
  assert.equal(g.stripe.test.secretKey, ''); assert.equal(g.stripe.test.secretKeySet, true); assert.equal(g.stripe.test.webhookSecretSet, true)
  assert.equal(await dbContains(SK_A), false); assert.equal(await dbContains(WH_A), false)
  // unrelated edit, blank secret, forged revisionId: nothing changes
  await save({ stripe: { label: 'Pay online', test: { secretKey: '', revisionId: 999 } } })
  const s = await settings()
  assert.equal(s.stripe.label, 'Pay online'); assert.equal(s.stripe.test.revisionId, revs[0].id)
  assert.equal((await revisions()).length, 1)
})

test('explicit clear needs confirmation, keeps history, and a blank field is not a clear', async () => {
  await save({ stripe: { live: { secretKey: 'sk_live_' + rnd(), webhookSecret: 'whsec_' + rnd() } } })
  const live = (await settings()).stripe.live.revisionId
  assert.ok(live)
  await assert.rejects(save({ stripe: { live: { clear: true } } }), /CLEAR/)
  await save({ stripe: { live: { clear: true, clearConfirm: 'CLEAR' } } })
  assert.equal((await settings()).stripe.live.revisionId, null)
  assert.ok((await revisions({ id: { equals: live } })).length === 1) // revision kept for unfinished payments
})

test('validation: wrong prefix, razorpay active, bad UPI/contact URL, incomplete razorpay, incomplete Stripe', async () => {
  await assert.rejects(save({ stripe: { test: { secretKey: 'sk_live_' + rnd() } } }), /sk_test_/)
  await assert.rejects(save({ stripe: { test: { webhookSecret: 'nope' } } }), /whsec_/)
  await assert.rejects(save({ activeOnlineProvider: 'razorpay' }), /not available yet/)
  await assert.rejects(save({ upi: { upiId: 'not-a-upi-id' } }), /UPI ID/)
  await assert.rejects(save({ upi: { enabled: true } }), /payee name/)
  await assert.rejects(save({ contactButtonUrl: 'javascript:alert(1)' }), /https/)
  await assert.rejects(save({ razorpay: { enabled: true } }), /Razorpay is enabled/)
  await assert.rejects(save({ stripe: { enabled: true, mode: 'live', live: { clear: true, clearConfirm: 'CLEAR' } }, legacyEnvCheckout: false }), /not both saved/)
  await save({ activeOnlineProvider: 'stripe', contactButtonUrl: '/contact', upi: { payeeName: 'Satsuki', upiId: 'satsuki@okaxis' } })
})

test('razorpay credentials: encrypted, masked, config only', async () => {
  const rk = 'rzp_test_' + rnd(), rs = rnd(), rw = rnd()
  await save({ razorpay: { mode: 'test', test: { publicKey: rk, secretKey: rs, webhookSecret: rw } } })
  assert.equal(await dbContains(rs), false); assert.equal(await dbContains(rw), false)
  const s = await settings(); assert.equal(s.razorpay.test.secretKeySet, true); assert.equal(s.razorpay.test.publicKeySet, true)
  await save({ razorpay: { enabled: true, displayEnabled: true } }) // configured, but never executable
  assert.equal(server.legacyStatus().ok, true)
})

test('going live needs GO LIVE and a passed connection test; mode change is audited', async () => {
  const live = (await settings()).stripe.live
  assert.equal(live.revisionId, null)
  await save({ legacyEnvCheckout: false, stripe: { enabled: true, mode: 'test' } }) // cutover with complete test credentials
  await save({ stripe: { live: { secretKey: 'sk_live_' + rnd(), webhookSecret: 'whsec_' + rnd() } } })
  await assert.rejects(save({ stripe: { mode: 'live' } }), /GO LIVE/)
  await assert.rejects(save({ stripe: { mode: 'live', liveConfirm: 'GO LIVE' } }), /connection test/)
  const id = (await settings()).stripe.live.revisionId
  await (p as any).update({ collection: 'payment-credentials', id, overrideAccess: true, data: { verifiedAt: new Date().toISOString(), lastTestOk: true } })
  await save({ stripe: { mode: 'live', liveConfirm: 'GO LIVE' } })
  assert.equal((await settings()).stripe.mode, 'live')
  assert.equal((await settings()).stripe.liveConfirm || '', '') // confirmation never persists
  await save({ stripe: { mode: 'test' } })
})

// ---------- checkout gate ----------
test('gate: ready Stripe passes; master OFF, all methods OFF, unselectable or forged methods fail with zero side effects', async () => {
  const f = await h.product(5)
  const before = await orderCount()
  const g = await checkoutGate(p, 'stripe'); assert.ok(g.ok && g.method === 'stripe'); if (g.ok && g.method === 'stripe') assert.equal(g.mode, 'test')
  assert.ok((await checkoutGate(p, undefined)).ok)

  const attempt = async (method: any) => {
    const res = await checkout(new Request('http://localhost/store/checkout', { method: 'POST', body: JSON.stringify({ method, items: [{ id: f.prod.id, variantId: f.prod.variants[0].id, quantity: 1 }] }) }))
    return { status: res.status, body: await res.json() as any }
  }
  for (const [method, status, code] of [['razorpay', 409, 'method_unavailable'], ['upi_qr', 409, 'method_unavailable'], ['bogus', 400, 'invalid_method'], [{ x: 1 }, 400, 'invalid_method']] as const) {
    const r = await attempt(method); assert.equal(r.status, status); assert.equal(r.body.code, code)
  }
  await save({ paymentsEnabled: false })
  for (const method of ['stripe', undefined, 'razorpay']) {
    const r = await attempt(method)
    assert.equal(r.status, 503); assert.equal(r.body.code, 'checkout_unavailable')
    assert.equal(r.body.unavailable.heading, 'Checkout temporarily unavailable')
    assert.equal(r.body.unavailable.contact.url, '/contact')
  }
  await save({ paymentsEnabled: true, stripe: { enabled: false } })
  assert.equal((await attempt('stripe')).status, 503)
  assert.equal(await orderCount(), before) // no order created
  assert.equal(await f.stockNow(), 5) // no stock held
  await save({ stripe: { enabled: true } }) // re-enable: saved credentials and preferences were preserved
  assert.ok((await checkoutGate(p, 'stripe')).ok)
})

test('gate: custom unavailable wording; missing credentials fail closed', async () => {
  await save({ paymentsEnabled: false, unavailableHeading: 'Closed for now', unavailableMessage: 'Back Monday.', showContactButton: false })
  const r = await checkoutGate(p, 'stripe')
  assert.ok(!r.ok && r.status === 503 && r.body.unavailable?.heading === 'Closed for now' && r.body.unavailable.contact === null)
  await save({ paymentsEnabled: true, showContactButton: true, unavailableHeading: '', unavailableMessage: '' })
  await save({ stripe: { test: { clear: true, clearConfirm: 'CLEAR' }, enabled: false } })
  assert.ok(!(await checkoutGate(p, 'stripe')).ok)
  await save({ stripe: { enabled: true, test: { secretKey: SK_A, webhookSecret: WH_A } } })
  assert.ok((await checkoutGate(p, 'stripe')).ok)
})

test('public payment-methods endpoint: safe fields only and no side effects', async () => {
  // The earlier Razorpay test switched Razorpay's display on; this test is about a setup where it is off.
  await save({ upi: { displayEnabled: true, enabled: true }, razorpay: { displayEnabled: false } })
  const before = await orderCount()
  const body = await (await methods()).json() as any
  assert.deepEqual(body.methods.map((m: any) => m.id), ['upi_qr', 'stripe']) // razorpay is not shown (display off)
  assert.equal(body.methods[0].state, 'ready') // direct UPI QR is complete (payee and UPI ID saved earlier)
  assert.equal(body.defaultMethod, 'upi_qr')
  const text = JSON.stringify(body)
  for (const bad of [SK_A, WH_A, 'satsuki@okaxis', 'revision', 'Satsuki']) assert.ok(!text.includes(bad), bad)
  assert.equal(await orderCount(), before)
  await save({ upi: { displayEnabled: false, enabled: false } })
})

// ---------- historical routing, rotation, webhooks ----------
test('orders keep their own credentials across rotation; same account follows the newest key; other account never used', async () => {
  const revA = (await settings()).stripe.test.revisionId
  REV_A = revA
  const { o } = await order({ paymentRevision: revA, paymentMode: 'test', paymentProvider: 'stripe' })
  await save({ stripe: { test: { secretKey: SK_B, webhookSecret: WH_B } } })
  const revB = (await settings()).stripe.test.revisionId
  REV_B = revB
  assert.notEqual(revA, revB)
  assert.equal((await revisions({ id: { equals: revA } }))[0].status, 'superseded')
  {
    const loaded: any = await (p as any).findByID({ collection: 'payment-credentials', id: revA, depth: 0, overrideAccess: true, context: { readSecrets: true } }).catch((e: any) => ({ err: String(e?.message || e) }))
    const fresh: any = await h.read(o.id)
    console.error('DEBUG rotation ' + JSON.stringify({
      createdOrder: { paymentRevision: o.paymentRevision, paymentMethod: o.paymentMethod, paymentMode: o.paymentMode },
      storedOrder: { paymentRevision: fresh.paymentRevision, paymentMethod: fresh.paymentMethod, paymentMode: fresh.paymentMode },
      revA, revB, loadedRev: { status: loaded.status, provider: loaded.provider, mode: loaded.mode, accountId: loaded.accountId, hasSecret: Boolean(loaded.secretKeyEnc), err: loaded.err },
      resolved: await server.resolveOrderCredentials(p, fresh).then((r: any) => (r ? { revisionId: r.revisionId, mode: r.mode } : null)),
    }))
  }
  // account unknown on both: exact revision only
  assert.equal((await server.resolveOrderCredentials(p, o))?.secretKey, SK_A)
  // same account on both: the newest key of that account serves the old order
  for (const id of [revA, revB]) await (p as any).update({ collection: 'payment-credentials', id, overrideAccess: true, data: { accountId: 'acct_same' } })
  assert.equal((await server.resolveOrderCredentials(p, o))?.secretKey, SK_B)
  // different account: old order stays on its own account
  await (p as any).update({ collection: 'payment-credentials', id: revB, overrideAccess: true, data: { accountId: 'acct_other' } })
  assert.equal((await server.resolveOrderCredentials(p, o))?.secretKey, SK_A)
  // retired revision: nothing resolves
  await (p as any).update({ collection: 'payment-credentials', id: revA, overrideAccess: true, data: { status: 'retired' } })
  assert.equal(await server.resolveOrderCredentials(p, o), null)
  await (p as any).update({ collection: 'payment-credentials', id: revA, overrideAccess: true, data: { status: 'superseded' } })
})

test('order provider, mode and revision are immutable once set', async () => {
  const revA = (await revisions())[0].id
  const { o } = await order({ paymentRevision: revA, paymentMode: 'test', paymentProvider: 'stripe' })
  await p.update({ collection: 'orders', id: o.id, data: { paymentRevision: 12345, paymentMode: 'live' } as any, context: { stockHandled: true } })
  const r: any = await h.read(o.id)
  assert.equal(r.paymentRevision, revA); assert.equal(r.paymentMode, 'test')
})

test('webhook: verified per revision; wrong secret, wrong account, wrong mode rejected; master OFF does not stop it', async () => {
  const revA = REV_A, revB = REV_B
  // A is account acct_same (set earlier), B is acct_other
  await (p as any).update({ collection: 'payment-credentials', id: revA, overrideAccess: true, data: { accountId: 'acct_same' } })
  const one = await order({ paymentRevision: revA, paymentMode: 'test', paymentProvider: 'stripe' })
  assert.equal(await send('whsec_' + rnd(), session(one.o)), 400) // unknown secret
  assert.equal(await send(WH_B, session(one.o)), 400) // verifies, but belongs to another account
  assert.equal(await send(LEGACY_WH, session(one.o)), 400) // legacy env secret can not touch a revision order
  assert.equal(await send(WH_A, session(one.o), { livemode: true }), 400) // live event on a test secret
  assert.equal(await status(one.o.id), 'awaiting_payment')
  await save({ paymentsEnabled: false }) // shutdown must not stop webhooks
  assert.equal(await send(WH_A, session(one.o)), 200)
  assert.equal(await status(one.o.id), 'paid')
  assert.equal(await send(WH_A, session(one.o)), 200) // duplicate delivery is harmless
  await save({ paymentsEnabled: true })
  // same account, rotated key: the new signing secret is accepted for the older order
  await (p as any).update({ collection: 'payment-credentials', id: revB, overrideAccess: true, data: { accountId: 'acct_same' } })
  const two = await order({ paymentRevision: revA, paymentMode: 'test', paymentProvider: 'stripe' })
  assert.equal(await send(WH_B, session(two.o)), 200)
  assert.equal(await status(two.o.id), 'paid')
})

test('legacy orders (no revision) keep working through the environment credentials only', async () => {
  const { o } = await order()
  assert.equal((await server.resolveOrderCredentials(p, o))?.secretKey, LEGACY_SK)
  assert.equal(await server.resolveOrderCredentials(p, { ...o, stripeSessionId: 'cs_live_x' }), null) // never across test/live
  assert.equal(await send(LEGACY_WH, session(o)), 200)
  assert.equal(await status(o.id), 'paid')
})

test('expiry keeps working with checkout shut down and uses each order credentials; unresolved credentials are reported', async () => {
  await save({ paymentsEnabled: false })
  const { f, o } = await order({ expiresAt: new Date(Date.now() - 1000).toISOString() })
  const fake = fakeStripe(o)
  assert.equal((await expireStaleOrders(p, async () => null)).failed >= 1, true)
  assert.equal(await f.stockNow(), 8) // credentials missing: the hold is kept, never released blindly
  assert.equal((await expireStaleOrders(p, async () => fake)).expired >= 1, true)
  assert.equal(await f.stockNow(), 10)
  await save({ paymentsEnabled: true })
})

// ---------- migration ----------
test('ENV import is idempotent, non-destructive, never prints secrets; backfill maps only provable orders', async () => {
  // Fresh store state: clear CMS test credentials first so the import has an empty target.
  await save({ stripe: { test: { clear: true, clearConfirm: 'CLEAR' }, enabled: false }, legacyEnvCheckout: true })
  const legacyOrders = [await order(), await order({ stripeSessionId: 'cs_live_' + rnd() }), await order({ stripeSessionId: 'cs_' + rnd() })]
  const r1 = await importLegacyStripeEnv(p, { backfill: true })
  assert.equal(r1.imported, true); assert.equal(r1.mode, 'test')
  assert.ok(!JSON.stringify(r1).includes(LEGACY_SK) && !JSON.stringify(r1).includes(LEGACY_WH))
  assert.equal(await dbContains(LEGACY_SK), false)
  const imported = await revisions({ source: { equals: 'env_import' } })
  assert.equal(imported.length, 1)
  const [a, b, c] = await Promise.all(legacyOrders.map((x) => h.read(x.o.id) as any))
  assert.equal(a.paymentRevision, imported[0].id); assert.equal(a.paymentMode, 'test')
  assert.equal(b.paymentRevision ?? null, null); assert.equal(b.needsReview, true) // live session vs test env key: flagged, untouched
  assert.equal(c.paymentRevision ?? null, null); assert.equal(c.needsReview, true) // unprovable mode: flagged
  const r2 = await importLegacyStripeEnv(p, { backfill: true })
  assert.equal(r2.imported, false); assert.match(r2.skippedReason || '', /not empty/)
  assert.equal((await revisions({ source: { equals: 'env_import' } })).length, 1)
  assert.equal(((await h.read(b.id)) as any).reviewNote, b.reviewNote) // flagged once, not repeated
  const r3 = await importLegacyStripeEnv(p, { cutover: true })
  assert.equal(r3.cutover, true)
  assert.equal((await settings()).legacyEnvCheckout, false)
  await save({ stripe: { enabled: true } })
})

test('drag-and-drop order is saved, drives checkout order, rejects duplicates, and is audited', async () => {
  await assert.rejects(save({ methodOrder: [{ method: 'stripe' }, { method: 'stripe' }, { method: 'upi_qr' }] }), /only once/)
  await save({ methodOrder: [{ method: 'stripe' }, { method: 'razorpay' }, { method: 'upi_qr' }], upi: { displayEnabled: true }, razorpay: { displayEnabled: true } })
  const body = await (await methods()).json() as any
  assert.deepEqual(body.methods.map((m: any) => m.id), ['stripe', 'razorpay', 'upi_qr'])
  await save({ methodOrder: [{ method: 'upi_qr' }, { method: 'stripe' }, { method: 'razorpay' }], upi: { displayEnabled: false }, razorpay: { displayEnabled: false } })
  const { docs } = await (p as any).find({ collection: 'payment-audit', depth: 0, limit: 200, overrideAccess: true })
  assert.ok(docs.some((d: any) => /Checkout method order/.test(d.summary)))
})

test('UPI QR: order is held, reference recorded, never auto-paid, staff confirmation sends the receipt, expiry releases', async () => {
  const { createUpiOrder, recordUpiReference } = await import('../src/lib/upiOrder.ts')
  const { buildUpiUri } = await import('../src/lib/upi.ts')
  await save({ upi: { enabled: true, displayEnabled: true, payeeName: 'Satsuki', upiId: 'satsuki@okaxis', verifyHoldHours: 6 } })
  assert.ok((await checkoutGate(p, 'upi_qr')).ok)
  const f = await h.product(10)
  const d = { name: 'Asha K', email: 'asha@example.org', phone: '+919876543210', line1: '12 Lake Rd', line2: '', city: 'Kochi', state: 'Kerala', postalCode: '682001' }
  const made: any = await createUpiOrder(p, [{ id: f.prod.id, variantId: f.prod.variants[0].id, quantity: 2 }] as any, d, { expiresAt: new Date(Date.now() + 60_000) })
  assert.ok(made.ok)
  const o: any = await h.read(made.order.id)
  assert.equal(o.status, 'awaiting_payment'); assert.equal(o.paymentMethod, 'upi_qr'); assert.equal(o.stockReserved, true)
  assert.equal(o.customerEmail, 'asha@example.org'); assert.equal(o.shippingAddress.postalCode, '682001')
  assert.equal(await f.stockNow(), 8)
  assert.match(buildUpiUri({ upiId: 'satsuki@okaxis', payeeName: 'Satsuki', amount: o.total, orderNumber: o.orderNumber }), new RegExp(`am=${o.total}\\.00`))
  // reference: recorded, hold extended, still unpaid
  const r: any = await recordUpiReference(p, o, '425187654321', 6)
  assert.ok(r.ok && r.masked.endsWith('4321'))
  const after: any = await h.read(o.id)
  assert.equal(after.status, 'awaiting_payment'); assert.equal(after.upiReference, '425187654321'); assert.equal(after.needsReview, true)
  assert.ok(new Date(after.expiresAt).getTime() > Date.now() + 5 * 3600_000)
  // screenshot: required mode refuses a reference until a real image is attached; fake images are refused
  const { saveUpiProof } = await import('../src/lib/upiProof.ts')
  // A real, minimal 1x1 PNG: Payload checks the file's real type, so a bare signature is refused.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
  const need: any = await createUpiOrder(p, [{ id: f.prod.id, variantId: f.prod.variants[0].id, quantity: 1 }] as any, d, { expiresAt: new Date(Date.now() + 60_000) })
  const needDoc: any = await h.read(need.order.id)
  assert.equal(((await recordUpiReference(p, needDoc, '555555555555', 6, true)) as any).code, 'proof_required')
  assert.equal(((await saveUpiProof(p, needDoc, Buffer.from('<svg/>'))) as any).ok, false)
  assert.equal(((await saveUpiProof(p, needDoc, png)) as any).ok, true)
  const withProof: any = await h.read(need.order.id)
  assert.ok(withProof.upiProof); assert.equal(withProof.status, 'awaiting_payment') // a screenshot never confirms payment
  assert.ok(((await recordUpiReference(p, withProof, '555555555555', 6, true)) as any).ok)
  // 0 hours = never auto-expire after a reference: expiry is pushed years away, the stock stays held
  const never: any = await createUpiOrder(p, [{ id: f.prod.id, variantId: f.prod.variants[0].id, quantity: 1 }] as any, d, { expiresAt: new Date(Date.now() + 60_000) })
  assert.ok(((await recordUpiReference(p, await h.read(never.order.id), '777777777777', 0)) as any).ok)
  assert.ok(new Date(((await h.read(never.order.id)) as any).expiresAt).getTime() > Date.now() + 3 * 365 * 24 * 3600_000)
  // the same reference cannot be claimed by another order
  const f2 = await h.product(10)
  const other: any = await createUpiOrder(p, [{ id: f2.prod.id, variantId: f2.prod.variants[0].id, quantity: 1 }] as any, d, { expiresAt: new Date(Date.now() + 60_000) })
  const dup: any = await recordUpiReference(p, await h.read(other.order.id), '425187654321', 6)
  assert.equal(dup.ok, false); assert.equal(dup.status, 409)
  // attempts are limited
  for (const u of ['111111111111', '222222222222']) assert.ok(((await recordUpiReference(p, await h.read(o.id), u, 6)) as any).ok)
  assert.equal(((await recordUpiReference(p, await h.read(o.id), '333333333333', 6)) as any).status, 429)
  // staff confirmation: paid by hand, stock stays held, no provider-record warning because a reference exists
  await p.update({ collection: 'orders', id: o.id, data: { status: 'paid' } as any, user: admin, overrideAccess: false })
  const paid: any = await h.read(o.id)
  assert.equal(paid.status, 'paid'); assert.equal(paid.confirmedVia, 'manual'); assert.equal(paid.stockReserved, true)
  assert.ok(!/No payment-provider record/.test(paid.reviewNote || ''))
  // an unconfirmed UPI order past its hold gives the stock back and is flagged when a reference had been sent
  const stale: any = await h.read(other.order.id)
  await p.update({ collection: 'orders', id: stale.id, data: { expiresAt: new Date(Date.now() - 1000).toISOString(), upiReference: '999999999999' } as any, context: { stockHandled: true } })
  assert.ok((await expireStaleOrders(p, async () => null)).expired >= 1)
  const gone: any = await h.read(stale.id)
  assert.equal(gone.status, 'expired'); assert.equal(gone.stockReserved, false); assert.equal(gone.needsReview, true)
  assert.equal(await f2.stockNow(), 10)
  await save({ upi: { enabled: false, displayEnabled: false } })
  assert.equal((await checkoutGate(p, 'upi_qr')).ok, false) // switched off: refused again
})

test('audit log records switch changes, rotations and clears without any secret', async () => {
  const { docs } = await (p as any).find({ collection: 'payment-audit', depth: 0, limit: 200, overrideAccess: true })
  const text = JSON.stringify(docs)
  assert.ok(docs.some((d: any) => /Master payment switch/.test(d.summary)))
  assert.ok(docs.some((d: any) => d.action === 'credentials_rotated'))
  assert.ok(docs.some((d: any) => d.action === 'credentials_cleared'))
  for (const bad of [SK_A, SK_B, WH_A, WH_B, LEGACY_SK, LEGACY_WH]) assert.ok(!text.includes(bad))
})
