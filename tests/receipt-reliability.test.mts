// R1B: receipt / setup-link reliability (durable lease, retries, additive codes, atomic account creation).
// Run: node --import tsx --test tests/receipt-reliability.test.mts
// Throw-away SQLite, fake Stripe signatures, a fake mail provider, failure injection by wrapping adapter methods. No network.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import Stripe from 'stripe'

const rnd = () => randomUUID().replace(/-/g, '').slice(0, 20)
const WH = 'whsec_r1b' + rnd()
Object.assign(process.env, { RESEND_API_KEY: 'local-fixture', STRIPE_SECRET_KEY: 'sk_test_r1b' + rnd(), STRIPE_WEBHOOK_SECRET: WH, CRON_SECRET: randomUUID() })
const { startHarness } = await import('./helpers/harness.mts')
const h = await startHarness()
const { p } = h
const tok = await import('../src/lib/setupTokens.ts')
const { hashSetupToken } = await import('../src/lib/orderToken.ts')
const order = await import('../src/lib/order.ts')
const { afterOrderCreated, afterOrderCreatedWhenVisible, retryPendingReceipts } = order
const claim = await import('../src/lib/receiptClaim.ts')
const { findCustomerByEmail } = await import('../src/lib/customer.ts')
const { POST: webhook } = await import('../src/app/store/webhook/route.ts')

const mails: { to: string[]; subject: string; text: string }[] = []
let failSends = false
const originalFetch = globalThis.fetch
globalThis.fetch = (async (url: any, opts: any) => {
  assert.equal(url, 'https://api.resend.com/emails')
  if (failSends) return new Response('provider down', { status: 500 })
  mails.push(JSON.parse(String(opts.body)))
  return Response.json({ id: 'local' })
}) as any

const printed: string[] = []
for (const level of ['log', 'info', 'warn', 'error'] as const) {
  const original = console[level].bind(console)
  console[level] = (...args: any[]) => { printed.push(args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ')); original(...args) }
}
after(async () => { globalThis.fetch = originalFetch; await h.stop() })
await p.updateGlobal({ slug: 'email-settings', data: { provider: 'resend', senderEmail: 'store@example.org' } })

let n = 0
const email = () => `r1b${++n}-${rnd()}@example.org`
const { hold } = await h.product(900)
const optIn = () => ({ accountOptIn: true, accountOptInAt: new Date().toISOString() })
async function paidOrder(extra: Record<string, any> = {}, paidAgoMs = 0) {
  const o = await hold({ customerEmail: email(), ...extra }, 1)
  return p.update({ collection: 'orders', id: o.id, data: { status: 'paid', paidAt: new Date(Date.now() - paidAgoMs).toISOString(), amountPaid: o.total }, context: { stockHandled: true } })
}
const mailsTo = (to: string) => mails.filter((m) => m.to.includes(to))
const linkOf = (m: { text: string }) => m.text.match(/\/account\/setup\?token=([A-Za-z0-9_-]{43})/)?.[1] ?? null
const rows = async (orderId: number) => (await p.find({ collection: 'account-setup-tokens', limit: 500, depth: 0, where: { order: { equals: orderId } } })).docs as any[]
const live = (rs: any[]) => rs.filter((r) => !r.revokedAt && !r.consumedAt)

// ---- failure injection: ESM exports cannot be patched, so wrap the adapter methods the code goes through ----
function inject(name: 'create' | 'updateOne' | 'run', when: (args: any) => boolean, times = 1) {
  const pgDb = !!(p.db as any).pool
  const key = name === 'run' && pgDb ? 'execute' : name
  const target = name === 'run' ? p.db.drizzle : p.db
  const original = target[key]
  let left = times
  target[key] = function (...a: any[]) {
    if (left > 0 && when(a[0])) { left--; throw new Error('injected failure') }
    return original.apply(this, a)
  }
  return { restore: () => { target[key] = original }, fired: () => times - left }
}
const sqlText = (q: any) => String((q?.queryChunks || []).map((c: any) => (typeof c === 'string' ? c : Array.isArray(c?.value) ? c.value.join('') : '')).join(''))

test('R1B account creation fails: no half-made account, no receipt, retry state recorded, then the retry completes', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer, ...optIn() })
  const f = inject('create', (a) => a?.collection === 'customers')
  try { assert.equal(await afterOrderCreated(p, o), 'retry') } finally { f.restore() }
  assert.equal(f.fired(), 1)
  assert.equal(mailsTo(buyer).length, 0)
  assert.equal(await findCustomerByEmail(p, buyer), null)
  const mid = await h.read(o.id)
  assert.equal(mid.accountOptInHandledAt ?? null, null)
  assert.equal(mid.orderReceivedEmailAt ?? null, null)
  assert.equal(mid.receiptLastFailure, 'account_create_failed')
  assert.equal(mid.receiptAttempts, 1)
  assert.ok(mid.receiptNextAttemptAt)
  assert.equal(mid.receiptClaimedAt ?? null, null)
  assert.equal(await afterOrderCreated(p, o), 'sent')
  const m = mailsTo(buyer); assert.equal(m.length, 1); assert.ok(linkOf(m[0]))
  assert.equal((await findCustomerByEmail(p, buyer))?.passwordSet, false)
})

test('R1B account created but linking the order fails: the account is rolled back, nothing is orphaned, retry works', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer, ...optIn() })
  const f = inject('updateOne', (a) => a?.collection === 'orders' && a?.data?.customer != null)
  try { assert.equal(await afterOrderCreated(p, o), 'retry') } finally { f.restore() }
  assert.equal(f.fired(), 1)
  assert.equal(await findCustomerByEmail(p, buyer), null, 'no orphan password-less account')
  assert.equal(mailsTo(buyer).length, 0)
  assert.equal(await afterOrderCreated(p, o), 'sent')
  assert.equal(mailsTo(buyer).length, 1)
})

test('R1B setup-code issuance fails: no wrong-copy receipt in between, the retry sends the link', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer, ...optIn() })
  const f = inject('create', (a) => a?.collection === 'account-setup-tokens')
  try { assert.equal(await afterOrderCreated(p, o), 'retry') } finally { f.restore() }
  assert.equal(mailsTo(buyer).length, 0)
  assert.equal((await h.read(o.id)).receiptLastFailure, 'setup_link_failed')
  assert.equal(await afterOrderCreated(p, o), 'sent')
  assert.ok(linkOf(mailsTo(buyer)[0]))
})

test('R1B provider failure: backoff is stored, the sweep waits for it, then sends once', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer, ...optIn() })
  failSends = true
  try { assert.equal(await afterOrderCreated(p, o), 'retry') } finally { failSends = false }
  const mid = await h.read(o.id)
  assert.equal(mid.receiptLastFailure, 'send_failed')
  assert.equal(mid.orderReceivedEmailAt ?? null, null)
  const early = await retryPendingReceipts(p, Date.now())
  assert.equal(mailsTo(buyer).length, 0)
  assert.ok(early.due >= 0)
  const later = await retryPendingReceipts(p, Date.now() + 10 * 60_000)
  assert.ok(later.sent >= 1)
  assert.equal(mailsTo(buyer).length, 1)
  assert.equal((await h.read(o.id)).receiptLastFailure ?? null, null)
})

test('R1B provider accepts but the sent marker cannot be saved: no duplicate while leased, the first link survives the later resend', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer, ...optIn() })
  const f = inject('run', (q) => sqlText(q).includes('order_received_email_at = '), 999)
  try { assert.equal(await afterOrderCreated(p, o), 'sent_unmarked') } finally { f.restore() }
  assert.equal(mailsTo(buyer).length, 1)
  const first = linkOf(mailsTo(buyer)[0])!
  assert.equal((await h.read(o.id)).orderReceivedEmailAt ?? null, null)
  assert.equal(await afterOrderCreated(p, o), 'claim_lost', 'a live lease blocks a duplicate send')
  assert.equal(mailsTo(buyer).length, 1)
  const sweep = await retryPendingReceipts(p, Date.now() + claim.RECEIPT_LEASE_MS + 5_000)
  assert.ok(sweep.sent >= 1)
  assert.equal(mailsTo(buyer).length, 2, 'at-least-once: the retry may send a second email')
  assert.ok(await tok.checkSetupToken(p, 'email_setup', first), 'the already delivered link still works')
  assert.ok(await tok.checkSetupToken(p, 'email_setup', linkOf(mailsTo(buyer)[1])!))
  assert.equal((await h.read(o.id)).receiptClaimedAt ?? null, null)
})

test('R1B the lease is a database compare-and-set: concurrent claims and a second connection see exactly one winner', async () => {
  const o = await paidOrder({ customerEmail: email() })
  const results = await Promise.all([1, 2, 3, 4, 5].map(() => claim.claimReceipt(p, o.id)))
  assert.equal(results.filter(Boolean).length, 1)
  const stale = new Date(Date.now() - claim.RECEIPT_LEASE_MS).toISOString()
  const pool = (p.db as any).pool
  if (pool) {
    const r = await pool.query(`UPDATE orders SET receipt_claimed_at = $1, receipt_attempts = COALESCE(receipt_attempts, 0) + 1 WHERE id = $2 AND order_received_email_at IS NULL AND (receipt_claimed_at IS NULL OR receipt_claimed_at < $3)`, [new Date().toISOString(), o.id, stale])
    assert.equal(Number(r.rowCount), 0, 'a second connection cannot take a live lease')
  } else {
    const db = new DatabaseSync(process.env.DATABASE_URI!.replace(/^file:/, ''))
    try {
      const r: any = db.prepare(`UPDATE orders SET receipt_claimed_at = ?, receipt_attempts = COALESCE(receipt_attempts, 0) + 1 WHERE id = ? AND order_received_email_at IS NULL AND (receipt_claimed_at IS NULL OR receipt_claimed_at < ?)`)
        .run(new Date().toISOString(), o.id, stale)
      assert.equal(Number(r.changes), 0, 'a second connection cannot take a live lease')
    } finally { db.close() }
  }
  assert.equal((await h.read(o.id)).receiptAttempts, 1)
  assert.equal(await claim.claimReceipt(p, o.id, Date.now() + claim.RECEIPT_LEASE_MS + 1000), true, 'an expired lease can be taken over')
})

test('R1B duplicate and concurrent Stripe events send one email and never cancel the delivered code', async () => {
  const buyer = email(); const o = await hold({ customerEmail: buyer, stripeSessionId: 'cs_test_' + rnd(), ...optIn() }, 1) // an unpaid hold, as the checkout makes it
  const signer = new Stripe('sk_test_signer')
  const session = { id: o.stripeSessionId, metadata: { orderId: String(o.id), orderNumber: o.orderNumber }, currency: 'inr', amount_total: o.total * 100,
    payment_status: 'paid', customer_details: { email: buyer, name: 'Buyer' }, payment_intent: 'pi_' + o.id }
  const send = async () => {
    const payload = JSON.stringify({ type: 'checkout.session.completed', livemode: false, data: { object: session } })
    const sig = signer.webhooks.generateTestHeaderString({ payload, secret: WH })
    return (await webhook(new Request('http://localhost/store/webhook', { method: 'POST', body: payload, headers: { 'stripe-signature': sig } }))).status
  }
  assert.deepEqual(await Promise.all([send(), send(), send()]), [200, 200, 200])
  assert.equal(mailsTo(buyer).length, 1)
  const code = linkOf(mailsTo(buyer)[0])!
  assert.equal(await send(), 200)
  assert.equal(mailsTo(buyer).length, 1)
  assert.ok(await tok.checkSetupToken(p, 'email_setup', code))
  assert.equal(live(await rows(o.id)).length, 1)
})

test('R1B UPI: the hook helper waits for the paid state; never-paid sends nothing and creates no account; saves after the send add no email', async () => {
  const buyer = email(); const o = await hold({ customerEmail: buyer, paymentMethod: 'upi_qr', ...optIn() }, 1)
  assert.equal(await afterOrderCreatedWhenVisible(p, o.id, { waitMs: 300, stepMs: 50 }), 'retry')
  assert.equal(mailsTo(buyer).length, 0); assert.equal(await findCustomerByEmail(p, buyer), null)
  const pending = afterOrderCreatedWhenVisible(p, o.id, { waitMs: 5000, stepMs: 50 })
  await new Promise((r) => setTimeout(r, 200))
  await p.update({ collection: 'orders', id: o.id, data: { status: 'paid' } }) // staff confirmation (runs the real manual-confirm hook)
  await pending
  const deadline = Date.now() + 5000
  while (!mailsTo(buyer).length && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50))
  assert.equal(mailsTo(buyer).length, 1)
  await p.update({ collection: 'orders', id: o.id, data: { reviewNote: 'checked' } })
  await p.update({ collection: 'orders', id: o.id, data: { trackingNumber: 'X1' } })
  await new Promise((r) => setTimeout(r, 400))
  assert.equal(mailsTo(buyer).length, 1)
})

test('R1B the sweep picks up a paid order nobody started (after a grace period), and never a fresh, refunded or old one', async () => {
  const stale = email(); const fresh = email(); const refunded = email()
  const a = await paidOrder({ customerEmail: stale }, 20 * 60_000)
  const b = await paidOrder({ customerEmail: fresh }, 1000)
  const c = await paidOrder({ customerEmail: refunded }, 20 * 60_000)
  await p.update({ collection: 'orders', id: c.id, data: { status: 'refunded' }, context: { stockHandled: true } })
  const old = await paidOrder({ customerEmail: email() }, 10 * 24 * 3600_000)
  const r = await retryPendingReceipts(p)
  assert.ok(r.sent >= 1)
  assert.equal(mailsTo(stale).length, 1)
  assert.equal(mailsTo(fresh).length, 0); assert.equal(mailsTo(refunded).length, 0)
  assert.equal((await h.read(old.id)).orderReceivedEmailAt ?? null, null)
  assert.ok(a && b)
})

test('R1B give-up: after repeated setup-link failures a plain receipt still goes out and staff are flagged', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer, ...optIn() })
  const f = inject('create', (a) => a?.collection === 'account-setup-tokens', 99)
  try {
    for (let i = 1; i < claim.RECEIPT_FALLBACK_AFTER; i++) assert.equal(await afterOrderCreated(p, o), 'retry')
    assert.equal(mailsTo(buyer).length, 0)
    assert.equal(await afterOrderCreated(p, o), 'sent')
  } finally { f.restore() }
  assert.equal(mailsTo(buyer).length, 1)
  assert.equal(linkOf(mailsTo(buyer)[0]), null)
  const after = await h.read(o.id)
  assert.equal(after.needsReview, true)
  assert.match(String(after.reviewNote), /setup link/i)
})

test('R1B repeated provider failure stops automatic retries and flags the order', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer })
  failSends = true
  try { for (let i = 0; i < claim.RECEIPT_HARD_MAX; i++) assert.equal(await afterOrderCreated(p, o), 'retry') } finally { failSends = false }
  const after = await h.read(o.id)
  assert.equal(after.receiptAttempts, claim.RECEIPT_HARD_MAX)
  assert.equal(after.needsReview, true)
  assert.equal(after.receiptNextAttemptAt ?? null, null)
  const r = await retryPendingReceipts(p, Date.now() + 24 * 3600_000)
  assert.equal(mailsTo(buyer).length, 0)
  assert.ok(r)
})

test('R1B additive issuance keeps at most three live codes and cancels the oldest', async () => {
  const buyer = email(); const o = await paidOrder({ customerEmail: buyer, ...optIn() })
  await afterOrderCreated(p, o)
  const cust: any = await findCustomerByEmail(p, buyer)
  const issued: string[] = []
  for (let i = 0; i < 4; i++) issued.push((await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: cust.id, orderId: o.id, keepExisting: true, maxLive: 3 })).token)
  assert.equal(live(await rows(o.id)).length, 3)
  assert.equal(await tok.checkSetupToken(p, 'email_setup', issued[0]), null)
  assert.ok(await tok.checkSetupToken(p, 'email_setup', issued[3]))
  await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: cust.id, orderId: o.id }) // default mode still replaces everything older
  assert.equal(live(await rows(o.id)).length, 1)
})

test('R1B no raw code or password reached any log line or stored row; log lines carry no address', async () => {
  const raw = mails.map(linkOf).filter(Boolean) as string[]
  assert.ok(raw.length > 3)
  for (const t of raw) assert.ok(!printed.some((l) => l.includes(t)), 'raw code in a log line')
  const all = (await p.find({ collection: 'account-setup-tokens', limit: 1000, depth: 0 })).docs
  for (const t of raw) assert.ok(!JSON.stringify(all).includes(t), 'raw code in a stored row')
  const receiptLines = printed.filter((l) => l.includes('"scope":"receipt"'))
  assert.ok(receiptLines.length > 0)
  for (const l of receiptLines) assert.ok(!/@|http|token/i.test(l), 'receipt log line must not hold an address, link or code: ' + l)
  assert.ok(hashSetupToken('email_setup', raw[0]) !== raw[0])
})
