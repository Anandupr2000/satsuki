// T26: the one-time "choose your password" link in the order-received email.
// Run: node --import tsx --test tests/setup-email.test.mts
// Throw-away SQLite, fake Stripe signatures, a fake mail provider. No network, no real data.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import Stripe from 'stripe'

const rnd = () => randomUUID().replace(/-/g, '').slice(0, 20)
const WH = 'whsec_t26' + rnd()
Object.assign(process.env, { RESEND_API_KEY: 'local-fixture', STRIPE_SECRET_KEY: 'sk_test_t26' + rnd(), STRIPE_WEBHOOK_SECRET: WH, CRON_SECRET: randomUUID() })
const { startHarness } = await import('./helpers/harness.mts')
const h = await startHarness()
const { p } = h
const tok = await import('../src/lib/setupTokens.ts')
const { orderToken, hashSetupToken } = await import('../src/lib/orderToken.ts')
const { afterOrderCreated } = await import('../src/lib/order.ts')
const { findCustomerByEmail } = await import('../src/lib/customer.ts')
const { hasActiveAccount } = await import('../src/lib/orderLinks.ts')
const { createUpiOrder, recordUpiReference } = await import('../src/lib/upiOrder.ts')
const { POST: webhook } = await import('../src/app/store/webhook/route.ts')

// ---- fake mail provider; a switch makes it fail so a failed send can be tested ----
const mails: { to: string[]; subject: string; text: string; html: string }[] = []
let failSends = false
const originalFetch = globalThis.fetch
globalThis.fetch = (async (url: any, opts: any) => {
  assert.equal(url, 'https://api.resend.com/emails')
  if (failSends) return new Response('provider down', { status: 500 })
  mails.push(JSON.parse(String(opts.body)))
  return Response.json({ id: 'local' })
}) as any

// ---- everything the process prints is collected, to prove a raw code is never logged ----
const printed: string[] = []
for (const level of ['log', 'info', 'warn', 'error'] as const) {
  const original = console[level].bind(console)
  console[level] = (...args: any[]) => { printed.push(args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ')); original(...args) }
}
after(async () => { globalThis.fetch = originalFetch; await h.stop() })
await p.updateGlobal({ slug: 'email-settings', data: { provider: 'resend', senderEmail: 'store@example.org' } })

let n = 0
const email = () => `t26buyer${++n}-${rnd()}@example.org`
const { hold } = await h.product(500)
async function paidOrder(extra: Record<string, any> = {}, paid = true) {
  const order = await hold({ customerEmail: email(), ...extra }, 1)
  if (!paid) return order
  return p.update({ collection: 'orders', id: order.id, data: { status: 'paid', paidAt: new Date().toISOString(), amountPaid: order.total }, context: { stockHandled: true } })
}
const optIn = () => ({ accountOptIn: true, accountOptInAt: new Date().toISOString() })
const rows = async (orderId?: number) => (await p.find({ collection: 'account-setup-tokens', limit: 500, depth: 0, ...(orderId ? { where: { order: { equals: orderId } } } : {}) })).docs as any[]
const mailsTo = (to: string) => mails.filter((m) => m.to.includes(to))
const linkOf = (m: { text: string }) => m.text.match(/\/account\/setup\?token=([A-Za-z0-9_-]{43})/)?.[1] ?? null
const waitFor = async (cond: () => boolean, ms = 4000) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 25)); return cond() }
const mkCustomer = (e: string, extra: Record<string, any> = {}) =>
  p.create({ collection: 'customers', data: { email: e, password: 'Tq7#vLm9-Xe2!' + rnd(), emailVerified: false, ...extra } as any })

const dbPath = process.env.DATABASE_URI!.replace(/^file:/, '')
function dbContains(text: string) {
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as any[]) {
      if (JSON.stringify(db.prepare(`SELECT * FROM "${t.name}"`).all(), (_k, v) => (typeof v === 'bigint' ? String(v) : v)).includes(text)) return true
    }
    return false
  } finally { db.close() }
}

// ---------------- eligible customer ----------------
test('T26 an opted-in, paid order gets one setup link; only its hash is stored, bound to this customer and order, 24 hours', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer, ...optIn() })
  const before = Date.now()
  await afterOrderCreated(p, o)
  const sent = mailsTo(buyer)
  assert.equal(sent.length, 1)
  const raw = linkOf(sent[0]); assert.ok(raw, 'the email carries /account/setup?token=…')
  const c: any = await findCustomerByEmail(p, buyer)
  const mine = await rows(o.id)
  assert.equal(mine.length, 1)
  const row = mine[0]
  assert.equal(row.tokenHash, hashSetupToken('email_setup', raw!)) // hash only…
  assert.equal(row.purpose, 'email_setup')
  assert.equal(String(typeof row.customer === 'object' ? row.customer.id : row.customer), String(c.id))
  assert.equal(String(typeof row.order === 'object' ? row.order.id : row.order), String(o.id))
  const life = new Date(row.expiresAt).getTime() - before
  assert.ok(life > 23.9 * 3600_000 && life <= 24 * 3600_000 + 60_000, 'configured 24 hour expiry')
  assert.equal(dbContains(raw!), false, 'the raw code is in no table (tokens, email log, orders, customers…)') // …never the code
  // The account is untouched by issuing: still closed and unverified, and nobody was signed in.
  assert.deepEqual([c.emailVerified, c.passwordSet, c.accountOrigin], [false, false, 'order_opt_in'])
  await assert.rejects(p.login({ collection: 'customers', data: { email: buyer, password: raw! } }))
  // Guest order tracking is kept: private link in the same email, order still a guest order.
  const after = await h.read(o.id)
  assert.equal(after.customerType, 'guest'); assert.equal(hasActiveAccount(after), false)
  assert.match(sent[0].text, new RegExp(`/track/${after.orderNumber}\\?t=${orderToken(after.orderNumber, after.linkVersion ?? 1)}`))
  assert.doesNotMatch(sent[0].text, /\/account\/register/, 'the register link (which refuses this email) is not sent')
  assert.ok(after.orderReceivedEmailAt)
  // The link is good for exactly this customer and order.
  const grant = await tok.checkSetupToken(p, 'email_setup', raw!, { orderNumber: o.orderNumber, customerId: c.id })
  assert.ok(grant)
  assert.equal(await tok.checkSetupToken(p, 'email_setup', raw!, { customerId: 999999 }), null)
})

test('T26 the setup-link text comes from the CMS template, with a default; a blank CMS value falls back to the default', async () => {
  const { EMAIL_DEFAULTS } = await import('../src/lib/emailTemplates.ts')
  assert.match(EMAIL_DEFAULTS.orderReceived.bodySetup, /\{setupLink\}/)
  assert.match(EMAIL_DEFAULTS.orderReceived.bodySetup, /\{trackingLink\}/)
  const saved: any = await p.findGlobal({ slug: 'email-settings', depth: 0 })
  assert.equal(saved.templates?.orderReceived?.bodySetup ?? EMAIL_DEFAULTS.orderReceived.bodySetup, EMAIL_DEFAULTS.orderReceived.bodySetup)
  try {
    await p.updateGlobal({ slug: 'email-settings', data: { templates: { orderReceived: { bodySetup: 'CMS-EDITED {name}: set up here {setupLink}' } } } })
    const buyer = email(); const o = await paidOrder({ customerEmail: buyer, ...optIn() })
    await afterOrderCreated(p, o)
    assert.match(mailsTo(buyer)[0].text, /^CMS-EDITED .*set up here http:\/\/localhost:3000\/account\/setup\?token=/)
    await p.updateGlobal({ slug: 'email-settings', data: { templates: { orderReceived: { bodySetup: '' } } } })
    const buyer2 = email(); const o2 = await paidOrder({ customerEmail: buyer2, ...optIn() })
    await afterOrderCreated(p, o2)
    assert.match(mailsTo(buyer2)[0].text, /Choose your password here/)
  } finally {
    await p.updateGlobal({ slug: 'email-settings', data: { templates: { orderReceived: { bodySetup: EMAIL_DEFAULTS.orderReceived.bodySetup } } } })
  }
})

// ---------------- not eligible ----------------
test('T26 no opt-in: no account, no code, and the normal guest receipt', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer })
  await afterOrderCreated(p, o)
  assert.equal(mailsTo(buyer).length, 1)
  assert.equal(linkOf(mailsTo(buyer)[0]), null)
  assert.match(mailsTo(buyer)[0].text, /\/account\/register\?order=/) // non-consenting guests keep the register link
  assert.equal(await findCustomerByEmail(p, buyer), null)
  assert.equal((await rows(o.id)).length, 0)
})

test('T26 unpaid, failed, cancelled and expired orders get no code and no email', async () => {
  for (const status of ['awaiting_payment', 'payment_failed', 'cancelled', 'expired']) {
    const buyer = email(); const o = await paidOrder({ customerEmail: buyer, ...optIn() }, false)
    if (status !== 'awaiting_payment') await p.update({ collection: 'orders', id: o.id, data: { status }, context: { stockHandled: true } })
    await afterOrderCreated(p, o).catch(() => undefined)
    assert.equal(mailsTo(buyer).length, 0, status)
    assert.equal((await rows(o.id)).length, 0, status)
    assert.equal(await findCustomerByEmail(p, buyer), null, status)
  }
})

test('T26 a refunded order gets no code', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer, ...optIn() })
  await p.update({ collection: 'orders', id: o.id, data: { status: 'refunded' }, context: { stockHandled: true } })
  await afterOrderCreated(p, o)
  assert.equal((await rows(o.id)).length, 0)
  assert.equal(mailsTo(buyer).length, 0)
})

test('T26 an existing account (unverified or verified) never gets a setup link and is never overwritten or taken over', async () => {
  const known = 'Known-Tq7#vLm9-Xe2!'
  const a = email(); const existingA: any = await mkCustomer(a, { emailVerified: false, password: known })
  const oa = await paidOrder({ customerEmail: a, ...optIn() })
  await afterOrderCreated(p, oa)
  assert.equal(linkOf(mailsTo(a)[0]), null)
  assert.equal((await rows(oa.id)).length, 0)
  assert.equal((await h.read(oa.id)).customer ?? null, null)
  assert.ok((await p.login({ collection: 'customers', data: { email: a, password: known } }) as any).token, 'original password still works')
  const row: any = await p.findByID({ collection: 'customers', id: existingA.id, depth: 0 })
  assert.deepEqual([row.emailVerified, row.passwordSet, row.accountOrigin], [false, true, 'self_registered'])

  const b = email(); const existingB: any = await mkCustomer(b, { emailVerified: true })
  const ob = await paidOrder({ customerEmail: b, ...optIn() })
  await afterOrderCreated(p, ob)
  assert.equal(linkOf(mailsTo(b)[0]), null)
  assert.match(mailsTo(b)[0].text, /after logging in/)
  assert.equal((await rows(ob.id)).length, 0)
  assert.equal(String((await h.read(ob.id)).customer), String(existingB.id))
})

test('T26 an order whose linked account has a different email is not given a link', async () => {
  const other: any = await mkCustomer(email(), { emailVerified: false, passwordSet: false, accountOrigin: 'order_opt_in' })
  const buyer = email()
  const o = await paidOrder({ customerEmail: buyer, ...optIn(), customer: other.id, accountOptInHandledAt: new Date().toISOString() })
  await afterOrderCreated(p, o)
  assert.equal(linkOf(mailsTo(buyer)[0]), null)
  assert.equal((await rows(o.id)).length, 0)
})

// ---------------- token rules ----------------
test('T26 the emailed link expires after 24 hours and works once', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer, ...optIn() })
  await afterOrderCreated(p, o)
  const raw = linkOf(mailsTo(buyer)[0])!
  const now = Date.now()
  assert.ok(await tok.checkSetupToken(p, 'email_setup', raw, {}, now + 23 * 3600_000))
  assert.equal(await tok.checkSetupToken(p, 'email_setup', raw, {}, now + 25 * 3600_000), null, 'expired')
  assert.equal(await tok.consumeSetupToken(p, 'email_setup', raw, {}, now + 25 * 3600_000), null)
  assert.ok(await tok.consumeSetupToken(p, 'email_setup', raw))
  assert.equal(await tok.consumeSetupToken(p, 'email_setup', raw), null, 'reuse refused')
  assert.equal(await tok.checkSetupToken(p, 'browser_setup', raw), null, 'purpose isolated')
})

test('T26 a link for one customer and order cannot be used for another', async () => {
  const a = email(); const b = email()
  const oa = await paidOrder({ customerEmail: a, ...optIn() }); const ob = await paidOrder({ customerEmail: b, ...optIn() })
  await afterOrderCreated(p, oa); await afterOrderCreated(p, ob)
  const rawA = linkOf(mailsTo(a)[0])!
  const cb: any = await findCustomerByEmail(p, b)
  assert.equal(await tok.checkSetupToken(p, 'email_setup', rawA, { customerId: cb.id }), null)
  assert.equal(await tok.checkSetupToken(p, 'email_setup', rawA, { orderNumber: ob.orderNumber }), null)
})

// ---------------- duplicates ----------------
test('T26 repeated and simultaneous payment events send one email and keep one live code', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer, ...optIn() })
  await Promise.all([afterOrderCreated(p, o), afterOrderCreated(p, o), afterOrderCreated(p, o)])
  await afterOrderCreated(p, o); await afterOrderCreated(p, o)
  assert.equal(mailsTo(buyer).length, 1)
  const live = (await rows(o.id)).filter((r) => !r.revokedAt && !r.consumedAt)
  assert.equal(live.length, 1)
  assert.equal(live[0].tokenHash, hashSetupToken('email_setup', linkOf(mailsTo(buyer)[0])!), 'the code that was emailed is the live one')
})

test('T26 a failed send leaves no "sent" marker; the retry sends one email whose code is live (R1B: the undelivered code is cancelled, earlier delivered ones are not)', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer, ...optIn() })
  failSends = true
  try { await afterOrderCreated(p, o) } finally { failSends = false }
  assert.equal(mailsTo(buyer).length, 0)
  assert.equal((await h.read(o.id)).orderReceivedEmailAt ?? null, null)
  await afterOrderCreated(p, o) // a repeat event, or a retry
  assert.equal(mailsTo(buyer).length, 1)
  const all = await rows(o.id)
  const live = all.filter((r) => !r.revokedAt && !r.consumedAt)
  assert.equal(live.length, 1)
  assert.equal(live[0].tokenHash, hashSetupToken('email_setup', linkOf(mailsTo(buyer)[0])!))
})

// ---------------- Stripe flow ----------------
const signer = new Stripe('sk_test_signer')
async function stripeEvent(session: any, type = 'checkout.session.completed') {
  const payload = JSON.stringify({ type, livemode: false, data: { object: session } })
  const sig = signer.webhooks.generateTestHeaderString({ payload, secret: WH })
  return (await webhook(new Request('http://localhost/store/webhook', { method: 'POST', body: payload, headers: { 'stripe-signature': sig } }))).status
}
const stripeSession = (o: any, paid = true) => ({
  id: o.stripeSessionId, metadata: { orderId: String(o.id), orderNumber: o.orderNumber }, currency: 'inr', amount_total: o.total * 100,
  payment_status: paid ? 'paid' : 'unpaid', customer_details: { email: o.customerEmail, name: 'Buyer' }, payment_intent: 'pi_' + o.id,
})

test('T26 Stripe: an unpaid session sends nothing; the paid event sends one email; the repeated event sends no second one', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer, stripeSessionId: 'cs_test_' + rnd(), ...optIn() }, false)
  assert.equal(await stripeEvent(stripeSession(o, false)), 200)
  assert.equal(mailsTo(buyer).length, 0); assert.equal((await rows(o.id)).length, 0)
  assert.equal(await findCustomerByEmail(p, buyer), null)

  assert.equal(await stripeEvent(stripeSession(o)), 200)
  assert.equal((await h.read(o.id)).status, 'paid')
  assert.equal(mailsTo(buyer).length, 1)
  const raw = linkOf(mailsTo(buyer)[0]); assert.ok(raw)
  assert.equal(await stripeEvent(stripeSession(o)), 200) // Stripe delivers events more than once
  assert.equal(await stripeEvent(stripeSession(o), 'checkout.session.async_payment_succeeded'), 200)
  assert.equal(mailsTo(buyer).length, 1)
  assert.equal((await rows(o.id)).filter((r) => !r.revokedAt).length, 1)
  assert.ok(await tok.checkSetupToken(p, 'email_setup', raw!), 'the emailed link is still the live one')
})

test('T26 Stripe: a failed or expired session never issues a code', async () => {
  for (const type of ['checkout.session.expired', 'checkout.session.async_payment_failed']) {
    const buyer = email(); const o = await paidOrder({ customerEmail: buyer, stripeSessionId: 'cs_test_' + rnd(), ...optIn() }, false)
    assert.equal(await stripeEvent(stripeSession(o, false), type), 200)
    assert.equal(mailsTo(buyer).length, 0, type); assert.equal((await rows(o.id)).length, 0, type)
    assert.equal(await findCustomerByEmail(p, buyer), null, type)
  }
})

// ---------------- UPI manual confirmation ----------------
const mkStaff = async (role: string) => ({ ...(await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: `${role}-${rnd()}@example.org`, password: 'Tq7#vLm9-Xe2!f' + rnd(), role } as any })), collection: 'users' as const })
const upiOrder = async (buyer: string, wantsAccount: boolean) => {
  const f = await h.product(10)
  const d = { name: 'Asha K', email: buyer, phone: '+919876543210', line1: '12 Lake Rd', line2: '', city: 'Kochi', state: 'Kerala', postalCode: '682001' }
  const made: any = await createUpiOrder(p, [{ id: f.prod.id, variantId: f.prod.variants[0].id, quantity: 1 }] as any, d, { expiresAt: new Date(Date.now() + 3_600_000), wantsAccount })
  assert.ok(made.ok)
  return h.read(made.order.id)
}

test('T26 UPI: reference and screenshot never issue a code; staff confirmation does, once', async () => {
  const staff: any = await mkStaff('admin')
  const buyer = email(); const o: any = await upiOrder(buyer, true)
  assert.equal(o.accountOptIn, true)
  assert.ok(((await recordUpiReference(p, o, String(Math.floor(Math.random() * 9e11) + 1e11), 6)) as any).ok)
  const { saveUpiProof } = await import('../src/lib/upiProof.ts')
  // A real, minimal 1x1 PNG: Payload checks the file's real type, so a bare 8-byte signature is not accepted here.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
  assert.ok(((await saveUpiProof(p, await h.read(o.id), png)) as any).ok)
  await new Promise((r) => setTimeout(r, 150))
  assert.equal((await h.read(o.id)).status, 'awaiting_payment')
  assert.equal(mailsTo(buyer).length, 0); assert.equal((await rows(o.id)).length, 0)
  assert.equal(await findCustomerByEmail(p, buyer), null, 'no account before staff confirm')

  // Staff, after checking the bank, mark it paid. The receipt step runs after the save, so wait for it.
  await p.update({ collection: 'orders', id: o.id, data: { status: 'paid' } as any, user: staff, overrideAccess: false })
  assert.equal((await h.read(o.id)).confirmedVia, 'manual')
  assert.ok(await waitFor(() => mailsTo(buyer).length >= 1), 'the confirmation email arrived')
  const raw = linkOf(mailsTo(buyer)[0]); assert.ok(raw)
  const c: any = await findCustomerByEmail(p, buyer)
  assert.deepEqual([c.emailVerified, c.passwordSet], [false, false])
  const mine = await rows(o.id)
  assert.equal(mine.length, 1); assert.equal(mine[0].tokenHash, hashSetupToken('email_setup', raw!))
  assert.equal(dbContains(raw!), false)

  // Further saves of an already confirmed order (status moves, repeated "Paid") send nothing more.
  await p.update({ collection: 'orders', id: o.id, data: { status: 'paid' } as any, user: staff, overrideAccess: false })
  await p.update({ collection: 'orders', id: o.id, data: { status: 'packed' } as any, user: staff, overrideAccess: false })
  await new Promise((r) => setTimeout(r, 400))
  assert.equal(mailsTo(buyer).length, 1)
  assert.equal((await rows(o.id)).filter((r) => !r.revokedAt).length, 1)
  assert.ok(await tok.checkSetupToken(p, 'email_setup', raw!))
})

test('T26 UPI: without the tick, staff confirmation sends the guest receipt and no code', async () => {
  const staff: any = await mkStaff('admin')
  const buyer = email(); const o: any = await upiOrder(buyer, false)
  await p.update({ collection: 'orders', id: o.id, data: { status: 'paid' } as any, user: staff, overrideAccess: false })
  assert.ok(await waitFor(() => mailsTo(buyer).length >= 1))
  assert.equal(linkOf(mailsTo(buyer)[0]), null)
  assert.equal((await rows(o.id)).length, 0)
  assert.equal(await findCustomerByEmail(p, buyer), null)
})

test('T26 UPI: an order that is never confirmed (expired or cancelled) never issues a code', async () => {
  const buyer = email(); const o: any = await upiOrder(buyer, true)
  await p.update({ collection: 'orders', id: o.id, data: { status: 'cancelled' } as any, context: { stockHandled: true } })
  await afterOrderCreated(p, o).catch(() => undefined)
  assert.equal(mailsTo(buyer).length, 0); assert.equal((await rows(o.id)).length, 0)
  assert.equal(await findCustomerByEmail(p, buyer), null)
})

// ---------------- secrecy ----------------
test('T26 no raw code reached any log line, any stored row or any API-readable record', async () => {
  const raws = mails.map(linkOf).filter(Boolean) as string[]
  assert.ok(raws.length >= 5, 'the earlier tests issued codes')
  const logs = printed.join('\n')
  for (const r of raws) {
    assert.ok(!logs.includes(r), 'never printed')
    assert.equal(dbContains(r), false, 'never stored')
  }
  const log = (await p.find({ collection: 'email-log', limit: 500, depth: 0 })).docs
  for (const r of raws) assert.ok(!JSON.stringify(log).includes(r), 'not in the email log')
  // The public order and customer records never carry codes or their hashes.
  const orders = await p.find({ collection: 'orders', limit: 500, depth: 0 })
  assert.ok(!/tokenHash|account-setup/.test(JSON.stringify(orders.docs)))
  // Shoppers and visitors cannot read the code table through the API.
  const shopper: any = { ...(await mkCustomer(email())), collection: 'customers' }
  await assert.rejects(p.find({ collection: 'account-setup-tokens', user: shopper, overrideAccess: false }))
  await assert.rejects(p.find({ collection: 'account-setup-tokens', user: undefined, overrideAccess: false }))
})
