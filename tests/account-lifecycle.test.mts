// Group C: T29 edge cases + T32 complete account lifecycle, across Stripe, UPI, the emailed link and the browser form.
// Run: node --import tsx --test tests/account-lifecycle.test.mts
// Throw-away SQLite, fake Stripe signatures, a fake mail provider. No network, no real data.
import { signedIn } from './helpers/roleConfig.mts'
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import Stripe from 'stripe'

const rnd = () => randomUUID().replace(/-/g, '').slice(0, 20)
const WH = 'whsec_gc' + rnd()
const CRON = 'cron-' + rnd()
Object.assign(process.env, { RESEND_API_KEY: 'local-fixture', STRIPE_SECRET_KEY: 'sk_test_gc' + rnd(), STRIPE_WEBHOOK_SECRET: WH, CRON_SECRET: CRON })
const { startHarness } = await import('./helpers/harness.mts')
const h = await startHarness()
const { p } = h
const tok = await import('../src/lib/setupTokens.ts')
const proof = await import('../src/lib/setupProof.ts')
const { orderToken, verifyOrderToken } = await import('../src/lib/orderToken.ts')
const { findCustomerByEmail, markVerified, sendMailboxConfirmation } = await import('../src/lib/customer.ts')
const { browserSetupOffer, activateBrowserSetup } = await import('../src/lib/browserSetup.ts')
const { createUpiOrder } = await import('../src/lib/upiOrder.ts')
const { setupPasswordAction, resetAction } = await import('../src/app/actions/account.ts')
const { POST: webhook } = await import('../src/app/store/webhook/route.ts')
const { POST: cron } = await import('../src/app/store/cron/expire-orders/route.ts')

const mails: { to: string[]; subject: string; text: string }[] = []
const originalFetch = globalThis.fetch
globalThis.fetch = (async (url: any, opts: any) => {
  assert.equal(url, 'https://api.resend.com/emails')
  mails.push(JSON.parse(String(opts.body)))
  return Response.json({ id: 'local' })
}) as any
after(async () => { globalThis.fetch = originalFetch; await h.stop() })
await p.updateGlobal({ slug: 'email-settings', data: { provider: 'resend', senderEmail: 'store@example.org' } })

let n = 0
const email = () => `lifecycle${++n}-${rnd()}@example.org`
const NOW = () => new Date().toISOString()
const HOUR = 3_600_000
const PW = 'Brightly-Lit-9'
const { hold } = await h.product(500)
const getC = (id: any) => p.findByID({ collection: 'customers', id, depth: 0 }) as Promise<any>
const getO = (id: any) => p.findByID({ collection: 'orders', id, depth: 0 }) as Promise<any>
const mailsTo = (to: string) => mails.filter((m) => m.to.includes(to))
const linkOf = (m: { text: string }) => m.text.match(/\/account\/setup\?token=([A-Za-z0-9_-]{43})/)?.[1] ?? null
const idOf = (v: any) => (v && typeof v === 'object' ? v.id : v)
const rows = async (orderId: number, purpose?: string) =>
  (await p.find({ collection: 'account-setup-tokens', depth: 0, limit: 100, where: { and: [{ order: { equals: orderId } }, ...(purpose ? [{ purpose: { equals: purpose } }] : [])] } })).docs as any[]
const loginWorks = async (e: string, pw: string) => { try { return Boolean((await p.login({ collection: 'customers', data: { email: e, password: pw } }) as any)?.token) } catch { return false } }
const waitFor = async (cond: () => boolean, ms = 4000) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 25)); return cond() }

async function guestOrder(buyer: string, extra: Record<string, any> = {}, paid = true) {
  const order = await hold({ customerEmail: buyer, ...extra }, 1)
  if (!paid) return order
  return p.update({ collection: 'orders', id: order.id, data: { status: 'paid', paidAt: NOW(), amountPaid: order.total }, context: { stockHandled: true } })
}
const signer = new Stripe('sk_test_signer')
async function stripeEvent(order: any, paid = true) {
  const session = { id: order.stripeSessionId, metadata: { orderId: String(order.id), orderNumber: order.orderNumber }, currency: 'inr', amount_total: order.total * 100, payment_status: paid ? 'paid' : 'unpaid', customer_details: { email: order.customerEmail, name: 'Buyer' }, payment_intent: 'pi_' + order.id }
  const payload = JSON.stringify({ type: 'checkout.session.completed', livemode: false, data: { object: session } })
  const sig = signer.webhooks.generateTestHeaderString({ payload, secret: WH })
  return (await webhook(new Request('http://localhost/store/webhook', { method: 'POST', body: payload, headers: { 'stripe-signature': sig } }))).status
}
/** A Stripe checkout with the tick (unpaid), and the browser proof the checkout would have given. */
async function stripeCheckout(buyer: string, optIn = true) {
  const o = await guestOrder(buyer, { stripeSessionId: 'cs_test_' + rnd(), ...(optIn ? { accountOptIn: true, accountOptInAt: NOW() } : {}) }, false)
  return { order: o, cookie: proof.addSetupProof(null, o.orderNumber, Date.now() + HOUR) }
}
type Out = { message?: string; redirect: string | null }
async function emailSubmit(token: string, password = PW): Promise<Out> {
  const fd = new FormData(); fd.set('token', token); fd.set('password', password); fd.set('confirm', password)
  try { return { message: (await setupPasswordAction(null, fd))?.message, redirect: null } } catch (e: any) {
    const d = String(e?.digest ?? ''); if (d.startsWith('NEXT_REDIRECT')) return { redirect: d.split(';')[2] }
    throw e
  }
}
/** The mailbox owner chooses a NEW password through a reset link (the reset email's link carries this token). */
async function resetSubmit(email: string, password: string): Promise<Out> {
  const token = (await p.forgotPassword({ collection: 'customers', data: { email }, disableEmail: true })) as string
  const fd = new FormData(); fd.set('token', token); fd.set('password', password)
  try { return { message: (await resetAction(null, fd))?.message, redirect: null } } catch (e: any) {
    const d = String(e?.digest ?? ''); if (d.startsWith('NEXT_REDIRECT')) return { redirect: d.split(';')[2] }
    throw e
  }
}
const mkStaff = async () => signedIn({ ...(await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: `admin-${rnd()}@example.org`, password: 'Tq7#vLm9-Xe2!f' + rnd(), role: 'admin' } as any })), collection: 'users' as const })

// ============ T32 lifecycle 1: Stripe, then the BROWSER path, then email verification ============
test('T32 Stripe + browser form: opt in, pay, choose a password on the thank-you page, log in, verify later', async () => {
  const buyer = email()
  const older = await guestOrder(buyer) // an earlier guest order for the same address
  const { order: o, cookie } = await stripeCheckout(buyer)

  // Nothing happens until the payment is confirmed.
  assert.equal(await stripeEvent(o, false), 200)
  assert.equal(mailsTo(buyer).length, 0); assert.equal(await findCustomerByEmail(p, buyer), null)
  assert.deepEqual(await browserSetupOffer(p, await getO(o.id), cookie), { kind: 'pending' })

  // Payment confirmed: account made (closed), one receipt with the setup link, still a guest order with its tracking link.
  assert.equal(await stripeEvent(o), 200)
  assert.equal(mailsTo(buyer).length, 1)
  const emailCode = linkOf(mailsTo(buyer)[0])!; assert.ok(emailCode)
  const c: any = await findCustomerByEmail(p, buyer)
  assert.deepEqual([c.passwordSet, c.emailVerified], [false, false])
  assert.equal(await loginWorks(buyer, PW), false, 'no password yet: cannot log in')
  const paid = await getO(o.id)
  assert.equal(paid.customerType, 'guest'); assert.equal(idOf(paid.customer), c.id)
  const trackToken = orderToken(paid.orderNumber, paid.linkVersion ?? 1)
  assert.ok(verifyOrderToken(paid.orderNumber, paid.linkVersion, trackToken), 'guest tracking works')

  // The thank-you page, in the checkout browser: the form. In another browser: the email message.
  assert.deepEqual(await browserSetupOffer(p, paid, null), { kind: 'email' })
  const offer: any = await browserSetupOffer(p, paid, cookie)
  assert.equal(offer.kind, 'form')
  assert.equal((await activateBrowserSetup(p, { token: offer.token, password: PW, cookieValue: cookie })).ok, true)

  // Now: can log in (by themselves), still unverified, only THIS order is theirs, its old tracking link is dead.
  assert.equal(await loginWorks(buyer, PW), true)
  const after = await getC(c.id); assert.deepEqual([after.passwordSet, after.emailVerified], [true, false])
  const done = await getO(o.id)
  assert.equal(done.customerType, 'account'); assert.equal(verifyOrderToken(done.orderNumber, done.linkVersion, trackToken), false)
  assert.equal((await getO(older.id)).customer ?? null, null, 'older order stays out until the email is verified')
  const user: any = { ...after, collection: 'customers' }
  const mine = (await p.find({ collection: 'orders', user, overrideAccess: false, depth: 0, limit: 100 })).docs.map((d: any) => d.id)
  assert.ok(mine.includes(o.id)); assert.ok(!mine.includes(older.id))
  assert.deepEqual(await browserSetupOffer(p, done, cookie), { kind: 'none' }, 'the form is gone once the account is active')

  // The emailed link no longer works, and using it never verifies anything.
  const late = await emailSubmit(emailCode)
  assert.equal(late.redirect, null); assert.ok(late.message)
  assert.equal((await getC(c.id)).emailVerified, false)

  // A plain "confirm your email" click is NOT enough here: the password was chosen in a browser, not by the mailbox owner.
  assert.equal(await markVerified(p, await getC(c.id)), 0)
  assert.equal((await getC(c.id)).emailVerified, false)
  assert.equal((await getO(older.id)).customer ?? null, null)
  // The mailbox owner proves the mailbox by choosing a NEW password through a reset email: that verifies the account,
  // replaces the browser password and only then joins the older orders.
  const NEW_PW = 'Fresh-Owner-Pass-31'
  assert.equal((await resetSubmit(buyer, NEW_PW)).redirect, '/account/login')
  assert.equal((await getC(c.id)).emailVerified, true)
  assert.equal(String(idOf((await getO(older.id)).customer)), String(c.id))
  assert.equal(await loginWorks(buyer, NEW_PW), true); assert.equal(await loginWorks(buyer, PW), false)
})

// ============ T32 lifecycle 2: Stripe, then the EMAILED link ============
test('T32 Stripe + emailed link: the link proves the mailbox, links older orders and cancels every old tracking link', async () => {
  const buyer = email()
  const older = await guestOrder(buyer)
  const oldTrack = orderToken(older.orderNumber, older.linkVersion ?? 1)
  const { order: o } = await stripeCheckout(buyer)
  assert.equal(await stripeEvent(o), 200)
  const raw = linkOf(mailsTo(buyer)[0])!; assert.ok(raw)

  const out = await emailSubmit(raw)
  assert.equal(out.redirect, '/account/login', 'never signed in automatically')
  const c: any = await findCustomerByEmail(p, buyer)
  assert.deepEqual([c.passwordSet, c.emailVerified], [true, true])
  assert.equal(await loginWorks(buyer, PW), true)
  const ol = await getO(older.id); const nw = await getO(o.id)
  assert.equal(String(idOf(ol.customer)), String(c.id)); assert.equal(nw.customerType, 'account')
  assert.equal(verifyOrderToken(ol.orderNumber, ol.linkVersion, oldTrack), false, 'older private link cancelled')
  assert.equal((await rows(o.id)).filter((r) => !r.revokedAt && !r.consumedAt).length, 0)
  // Replays: the link, and a browser form for the same order, are both dead.
  assert.ok((await emailSubmit(raw, 'Another-Pass-77')).message)
  assert.deepEqual(await browserSetupOffer(p, nw, proof.addSetupProof(null, nw.orderNumber, Date.now() + HOUR)), { kind: 'none' })
})

// ============ T32 lifecycle 3: UPI manual confirmation ============
test('T32 UPI: nothing before staff confirm; after it the emailed link works; there is no browser form without a proof', async () => {
  const staff: any = await mkStaff()
  const buyer = email()
  const f = await h.product(10)
  const d = { name: 'Asha K', email: buyer, phone: '+919876543210', line1: '12 Lake Rd', line2: '', city: 'Kochi', state: 'Kerala', postalCode: '682001' }
  const made: any = await createUpiOrder(p, [{ id: f.prod.id, variantId: f.prod.variants[0].id, quantity: 1 }] as any, d, { expiresAt: new Date(Date.now() + HOUR), wantsAccount: true })
  assert.ok(made.ok)
  const o = await getO(made.order.id)
  assert.equal(mailsTo(buyer).length, 0); assert.equal(await findCustomerByEmail(p, buyer), null)
  assert.deepEqual(await browserSetupOffer(p, o, null), { kind: 'pending' }, 'unconfirmed UPI never gets an account or a form')

  await p.update({ collection: 'orders', id: o.id, data: { status: 'paid' } as any, user: staff, overrideAccess: false })
  assert.ok(await waitFor(() => mailsTo(buyer).length >= 1))
  const raw = linkOf(mailsTo(buyer)[0])!; assert.ok(raw)
  assert.deepEqual(await browserSetupOffer(p, await getO(o.id), null), { kind: 'email' }, 'no proof was ever issued for UPI')
  assert.equal((await rows(o.id, 'browser_setup')).length, 0)
  assert.equal((await emailSubmit(raw)).redirect, '/account/login')
  assert.equal(await loginWorks(buyer, PW), true)
  assert.equal((await getC(idOf((await getO(o.id)).customer))).emailVerified, true)
})

// ============ T29 edge cases ============
test('T29 the emailed link and the browser form racing: exactly one password wins', async () => {
  const buyer = email()
  const { order: o, cookie } = await stripeCheckout(buyer)
  assert.equal(await stripeEvent(o), 200)
  const raw = linkOf(mailsTo(buyer)[0])!
  const offer: any = await browserSetupOffer(p, await getO(o.id), cookie)
  assert.equal(offer.kind, 'form')
  const [b, e] = await Promise.all([
    activateBrowserSetup(p, { token: offer.token, password: 'Browser-Pass-123', cookieValue: cookie }),
    emailSubmit(raw, 'Emailed-Pass-4567'),
  ])
  const browserWon = b.ok; const emailWon = e.redirect === '/account/login'
  assert.equal(Number(browserWon) + Number(emailWon), 1, 'exactly one succeeded')
  assert.equal(await loginWorks(buyer, 'Browser-Pass-123'), browserWon)
  assert.equal(await loginWorks(buyer, 'Emailed-Pass-4567'), emailWon)
})

test('T29 an account registered between ticking the box and paying is never touched, given a link or a form', async () => {
  const buyer = email()
  const { order: o, cookie } = await stripeCheckout(buyer)
  const known = 'Original-Pass-77!x'
  const existing: any = await p.create({ collection: 'customers', data: { email: buyer, password: known, emailVerified: true } as any })
  assert.equal(await stripeEvent(o), 200)
  assert.equal(mailsTo(buyer).length, 1); assert.equal(linkOf(mailsTo(buyer)[0]), null)
  assert.equal((await rows(o.id)).length, 0)
  assert.deepEqual(await browserSetupOffer(p, await getO(o.id), cookie), { kind: 'none' })
  assert.equal(await loginWorks(buyer, known), true, 'original password intact')
  assert.equal((await getC(existing.id)).emailVerified, true)
  assert.equal((await p.find({ collection: 'customers', where: { email: { equals: buyer } }, depth: 0 })).totalDocs, 1)
})

test('T29 a second opted-in order while the first account still has no password makes no second account and no new code', async () => {
  const buyer = email()
  const first = await stripeCheckout(buyer)
  assert.equal(await stripeEvent(first.order), 200)
  const firstCode = linkOf(mailsTo(buyer)[0])!
  const second = await stripeCheckout(buyer)
  assert.equal(await stripeEvent(second.order), 200)
  assert.equal((await p.find({ collection: 'customers', where: { email: { equals: buyer } }, depth: 0 })).totalDocs, 1)
  assert.equal((await rows(second.order.id)).length, 0)
  assert.equal(linkOf(mailsTo(buyer)[mailsTo(buyer).length - 1]), null)
  assert.deepEqual(await browserSetupOffer(p, await getO(second.order.id), second.cookie), { kind: 'none' })
  assert.ok(await tok.checkSetupToken(p, 'email_setup', firstCode), 'the first email link is still the way in')
})

test('T29 an unverified account sees only its own orders and can read no setup codes', async () => {
  const a = email(); const b = email()
  const ca = await stripeCheckout(a); const cb = await stripeCheckout(b)
  assert.equal(await stripeEvent(ca.order), 200); assert.equal(await stripeEvent(cb.order), 200)
  for (const [x, ck] of [[ca, ca.cookie], [cb, cb.cookie]] as const) {
    const off: any = await browserSetupOffer(p, await getO(x.order.id), ck)
    assert.equal((await activateBrowserSetup(p, { token: off.token, password: PW, cookieValue: ck })).ok, true)
  }
  const userA: any = { ...(await findCustomerByEmail(p, a)), collection: 'customers' }
  assert.equal(userA.emailVerified, false)
  const seen = (await p.find({ collection: 'orders', user: userA, overrideAccess: false, depth: 0, limit: 100 })).docs.map((d: any) => d.id)
  assert.ok(seen.includes(ca.order.id)); assert.ok(!seen.includes(cb.order.id))
  await assert.rejects(p.find({ collection: 'account-setup-tokens', user: userA, overrideAccess: false }))
  await assert.rejects(p.findByID({ collection: 'orders', id: cb.order.id, user: userA, overrideAccess: false }))
})

test('T29 the scheduled cleanup removes codes that ended over a week ago and keeps live ones', async () => {
  const buyer = email()
  const { order: o, cookie } = await stripeCheckout(buyer)
  assert.equal(await stripeEvent(o), 200)
  const live: any = await browserSetupOffer(p, await getO(o.id), cookie)
  const c: any = await findCustomerByEmail(p, buyer)
  const { token: dead } = await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: c.id, orderId: o.id })
  const [deadRow] = (await rows(o.id, 'email_setup'))
  await p.update({ collection: 'account-setup-tokens', id: deadRow.id, data: { expiresAt: new Date(Date.now() - 9 * 24 * HOUR).toISOString() } })
  assert.ok(dead)
  const res = await cron(new Request('http://localhost/store/cron/expire-orders', { method: 'POST', headers: { authorization: `Bearer ${CRON}` } }))
  assert.equal(res.status, 200)
  const left = await rows(o.id)
  assert.ok(!left.some((r) => r.id === deadRow.id), 'old code deleted')
  assert.ok(await tok.checkSetupToken(p, 'browser_setup', live.token), 'live code kept')
})

// ============ Part AI6, option B: older orders join only after a fresh mailbox email that also sets a new password ============
async function takeoverSetup() {
  const victim = email()
  const older = await guestOrder(victim) // the real owner's earlier order
  const { order: o, cookie } = await stripeCheckout(victim) // somebody else orders with this address and ticks the box
  assert.equal(await stripeEvent(o), 200)
  const off: any = await browserSetupOffer(p, await getO(o.id), cookie)
  assert.equal((await activateBrowserSetup(p, { token: off.token, password: 'Attacker-Pass-55', cookieValue: cookie })).ok, true)
  const c: any = await findCustomerByEmail(p, victim)
  return { victim, older, o, c }
}

test('AI6 a confirm-email click never verifies or links anything for an account whose password was chosen in a browser', async () => {
  const { older, c } = await takeoverSetup()
  assert.equal(await markVerified(p, c), 0)
  const after = await getC(c.id)
  assert.equal(after.emailVerified, false)
  assert.equal((await getO(older.id)).customer ?? null, null, 'the owner\'s older order is not in that account')
})

test('AI6 for such an account the "send the link again" email is a password-reset email, and an ordinary account still gets the normal one', async () => {
  const { victim, c } = await takeoverSetup()
  const before = mails.length
  assert.equal((await sendMailboxConfirmation(p, c)).ok, true)
  const sent = mails.slice(before).filter((m) => m.to.includes(victim))
  assert.equal(sent.length, 1)
  assert.match(sent[0].subject, /Reset your/); assert.match(sent[0].text, /\/account\/reset-password\?token=/)
  assert.doesNotMatch(sent[0].text, /\/account\/verify/)

  const plain = email()
  const reg: any = await p.create({ collection: 'customers', data: { email: plain, password: 'Self-Registered-Pw-9', emailVerified: false } as any })
  const b2 = mails.length
  assert.equal((await sendMailboxConfirmation(p, reg)).ok, true)
  const m2 = mails.slice(b2).filter((m) => m.to.includes(plain))
  assert.match(m2[0].subject, /Confirm your email/); assert.match(m2[0].text, /\/account\/verify/)
  assert.ok((await markVerified(p, reg)) >= 0); assert.equal((await getC(reg.id)).emailVerified, true, 'ordinary accounts verify as before')
})

test('AI6 the mailbox owner\'s reset replaces the browser password, ends the earlier login, verifies and joins older orders', async () => {
  const { victim, older, o, c } = await takeoverSetup()
  const oldTrack = orderToken(older.orderNumber, older.linkVersion ?? 1)
  // The first person logs in with the password they chose and holds a session.
  const attacker: any = await p.login({ collection: 'customers', data: { email: victim, password: 'Attacker-Pass-55' } })
  const asAttacker = async () => (await p.auth({ headers: new Headers({ Authorization: `JWT ${attacker.token}` }) })).user
  assert.ok(await asAttacker(), 'the session works before the reset')

  const NEW_PW = 'Owner-Chosen-Pass-77'
  assert.equal((await resetSubmit(victim, NEW_PW)).redirect, '/account/login', 'sent to log in: not signed in automatically')
  const after = await getC(c.id)
  assert.deepEqual([after.emailVerified, after.passwordSet], [true, true])
  assert.equal(await loginWorks(victim, 'Attacker-Pass-55'), false)
  assert.equal(await loginWorks(victim, NEW_PW), true)
  assert.equal(await asAttacker(), null, 'the earlier session is dead')
  const ol = await getO(older.id)
  assert.equal(String(idOf(ol.customer)), String(c.id)); assert.equal(verifyOrderToken(ol.orderNumber, ol.linkVersion, oldTrack), false)
  assert.equal((await getO(o.id)).customerType, 'account')
})

test('AI6 a reset on an ordinary (self-registered) account keeps its existing behaviour: no automatic verification', async () => {
  const e = email()
  const reg: any = await p.create({ collection: 'customers', data: { email: e, password: 'Self-Registered-Pw-9', emailVerified: false } as any })
  const old = await guestOrder(e)
  const r = await resetSubmit(e, 'Reset-By-Self-Pass-3').catch((x: any) => ({ redirect: 'threw', message: String(x?.message) }))
  // The ordinary path signs in through a cookie, which needs a real request; what matters is that nothing was verified or linked.
  assert.notEqual(r.redirect, '/account/login')
  assert.equal((await getC(reg.id)).emailVerified, false)
  assert.equal((await getO(old.id)).customer ?? null, null)
})
