// Group B: T30 browser proof, T31 browser activation, T27 thank-you offer (logic level).
// Run: node --import tsx --test tests/browser-setup.test.mts
// Throw-away SQLite, no network, no real data. The page and the cookie-reading server action need a Next request,
// so they are exercised through the library functions they call (lib/browserSetup.ts, lib/setupProof.ts).
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { startHarness } from './helpers/harness.mts'

process.env.RESEND_API_KEY = 'local-fixture'
const h = await startHarness()
const { p } = h
const tok = await import('../src/lib/setupTokens.ts')
const proof = await import('../src/lib/setupProof.ts')
const { addPending } = await import('../src/lib/pendingOrders.ts')
const { hashSetupToken } = await import('../src/lib/orderToken.ts')
const { ensureConsentAccount } = await import('../src/lib/customer.ts')
const { browserSetupOffer, activateBrowserSetup } = await import('../src/lib/browserSetup.ts')
const { setupPasswordAction } = await import('../src/app/actions/account.ts')
after(async () => { await h.stop() })

let n = 0
const email = () => `browser${++n}@example.org`
const PW = 'Brightly-Lit-9'
const NOW = () => new Date().toISOString()
const { hold } = await h.product(500)
const HOUR = 3_600_000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function paidOrder(extra: Record<string, any> = {}, paid = true) {
  const order = await hold({ customerEmail: email(), ...extra }, 1)
  if (!paid) return order
  return p.update({ collection: 'orders', id: order.id, data: { status: 'paid', paidAt: NOW(), amountPaid: order.total }, context: { stockHandled: true } })
}
/** A paid, opted-in order whose account was made after payment (T24) and is waiting for a password. */
async function eligible(buyer = email()) {
  const o0 = await paidOrder({ customerEmail: buyer, accountOptIn: true, accountOptInAt: NOW() })
  const r: any = await ensureConsentAccount(p, o0.id)
  assert.equal(r.status, 'created')
  const order = await getO(o0.id)
  const cookie = proof.addSetupProof(null, order.orderNumber, Date.now() + HOUR)
  return { buyer, order, orderId: o0.id as number, customerId: r.customerId as number, cookie }
}
const getC = (id: any) => p.findByID({ collection: 'customers', id, depth: 0 }) as Promise<any>
const getO = (id: any) => p.findByID({ collection: 'orders', id, depth: 0 }) as Promise<any>
const rows = async (orderId: number, purpose?: string) =>
  (await p.find({ collection: 'account-setup-tokens', depth: 0, limit: 100, where: { and: [{ order: { equals: orderId } }, ...(purpose ? [{ purpose: { equals: purpose } }] : [])] } })).docs as any[]
const loginWorks = async (e: string, pw: string) => { try { return Boolean((await p.login({ collection: 'customers', data: { email: e, password: pw } }) as any)?.token) } catch { return false } }
const offerFor = async (s: Awaited<ReturnType<typeof eligible>>, cookie: string | null = s.cookie) => browserSetupOffer(p, await getO(s.orderId), cookie)

// ---------------- T30: the proof cookie ----------------
test('T30 a proof is genuine only for its own order, expires, and cannot be forged or borrowed from another cookie', async () => {
  const a = 'SAT-1700000000000-AAAAAAAAAA'; const b = 'SAT-1700000000000-BBBBBBBBBB'
  const v = proof.addSetupProof(null, a, Date.now() + HOUR)
  assert.equal(proof.hasSetupProof(v, a), true)
  assert.equal(proof.hasSetupProof(v, b), false, 'another order')
  assert.equal(proof.hasSetupProof(null, a), false)
  assert.equal(proof.hasSetupProof(`${a}:${Date.now() + HOUR}.forgedforgedforgedforgedforged12`, a), false, 'forged signature')
  assert.equal(proof.hasSetupProof(addPending(null, a, Date.now() + HOUR), a), false, 'a pending-order cookie is not a setup proof')
  const old = proof.addSetupProof(null, a, Date.now() - 1000)
  await sleep(5)
  assert.equal(proof.hasSetupProof(old, a), false, 'expired')
  // Several orders in one cookie, newest five kept; removing one leaves the others.
  let multi: string | null = null
  const nums = Array.from({ length: 7 }, (_, i) => `SAT-1700000000000-N${i}AAAAAAAA`)
  for (const num of nums) multi = proof.addSetupProof(multi, num, Date.now() + HOUR)
  assert.equal(proof.parseSetupProofs(multi).length, proof.MAX_SETUP_PROOFS)
  assert.equal(proof.hasSetupProof(multi, nums[6]), true); assert.equal(proof.hasSetupProof(multi, nums[0]), false)
  const rest = proof.removeSetupProof(multi, nums[6])
  assert.equal(proof.hasSetupProof(rest, nums[6]), false); assert.equal(proof.hasSetupProof(rest, nums[5]), true)
})

test('T30 the cookie the checkout sets is HttpOnly, lax, order-bound, carries no email or setup code, and builds on an existing cookie', () => {
  const c = proof.setupProofCookie(null, 'SAT-1700000000000-AAAAAAAAAA', Date.now() + HOUR, true)
  assert.equal(c.name, 'satsuki-setup-proof')
  assert.deepEqual([c.options.httpOnly, c.options.sameSite, c.options.secure, c.options.path], [true, 'lax', true, '/'])
  assert.match(c.value, /^SAT-1700000000000-AAAAAAAAAA:\d+\.[A-Za-z0-9_-]{32}$/)
  assert.ok(c.options.maxAge > 3600 && c.options.maxAge < 3700)
  const second = proof.setupProofCookie(`${c.name}=${encodeURIComponent(c.value)}`, 'SAT-1700000000000-BBBBBBBBBB', Date.now() + HOUR, false)
  assert.equal(proof.parseSetupProofs(second.value).length, 2)
  assert.equal(second.options.secure, false)
})

// ---------------- T27: what the thank-you page may offer ----------------
test('T27 the form (with a one-time code) is offered only to the browser holding the proof; the code is hashed, bound, 30 minutes', async () => {
  const s = await eligible()
  const before = Date.now()
  const offer: any = await offerFor(s)
  assert.equal(offer.kind, 'form')
  const mine = await rows(s.orderId, 'browser_setup')
  assert.equal(mine.length, 1)
  assert.equal(mine[0].tokenHash, hashSetupToken('browser_setup', offer.token))
  assert.equal(String(typeof mine[0].customer === 'object' ? mine[0].customer.id : mine[0].customer), String(s.customerId))
  const life = new Date(mine[0].expiresAt).getTime() - before
  assert.ok(life > 29.9 * 60_000 && life <= 30 * 60_000 + 60_000)
  const row = JSON.stringify(mine[0]); assert.ok(!row.includes(offer.token), 'only the hash is stored')
  // Asking again replaces the code (the old one dies), so there is only ever one live browser code.
  const again: any = await offerFor(s)
  assert.notEqual(again.token, offer.token)
  assert.equal((await rows(s.orderId, 'browser_setup')).filter((r) => !r.revokedAt && !r.consumedAt).length, 1)
  assert.equal(await tok.checkSetupToken(p, 'browser_setup', offer.token), null)
  assert.ok(await tok.checkSetupToken(p, 'browser_setup', again.token))
})

test('T27 another browser, an expired proof, or another order\'s proof gets the "we emailed you" message and no code', async () => {
  const s = await eligible(); const other = await eligible()
  for (const cookie of [null, '', proof.addSetupProof(null, other.order.orderNumber, Date.now() + HOUR), 'SAT-1:garbage']) {
    assert.deepEqual(await offerFor(s, cookie), { kind: 'email' })
  }
  assert.equal((await rows(s.orderId, 'browser_setup')).length, 0)
})

test('T27 no offer without the tick, for an existing account, for a closed or unpaid order, or once the account is active', async () => {
  const plain = await paidOrder()
  assert.deepEqual(await browserSetupOffer(p, plain, proof.addSetupProof(null, plain.orderNumber, Date.now() + HOUR)), { kind: 'none' })

  const known = email(); await p.create({ collection: 'customers', data: { email: known, password: 'Tq7#vLm9-Xe2!k1', emailVerified: true } as any })
  const o = await paidOrder({ customerEmail: known, accountOptIn: true, accountOptInAt: NOW() })
  await ensureConsentAccount(p, o.id)
  assert.deepEqual(await browserSetupOffer(p, await getO(o.id), proof.addSetupProof(null, o.orderNumber, Date.now() + HOUR)), { kind: 'none' })
  assert.equal((await rows(o.id)).length, 0)

  const u = await paidOrder({ customerEmail: email(), accountOptIn: true, accountOptInAt: NOW() }, false)
  assert.deepEqual(await browserSetupOffer(p, u, proof.addSetupProof(null, u.orderNumber, Date.now() + HOUR)), { kind: 'pending' }, 'unpaid: no account yet, nothing issued')
  assert.equal((await rows(u.id)).length, 0)

  const s = await eligible()
  await p.update({ collection: 'orders', id: s.orderId, data: { status: 'refunded' }, context: { stockHandled: true } })
  assert.deepEqual(await offerFor(s), { kind: 'none' })

  const t = await eligible()
  await activateBrowserSetup(p, { token: (await offerFor(t) as any).token, password: PW, cookieValue: t.cookie })
  assert.deepEqual(await offerFor(t), { kind: 'none' }, 'already activated')
})

test('T27 paid with consent but the account is not made yet: "pending" (the page refreshes), nothing issued', async () => {
  const o = await paidOrder({ customerEmail: email(), accountOptIn: true, accountOptInAt: NOW() })
  assert.deepEqual(await browserSetupOffer(p, o, proof.addSetupProof(null, o.orderNumber, Date.now() + HOUR)), { kind: 'pending' })
  assert.equal((await rows(o.id)).length, 0)
})

// ---------------- T31: activation ----------------
test('T31 activation sets the password, leaves the email UNVERIFIED, keeps older orders out, and never signs anyone in', async () => {
  const buyer = email()
  const older = await paidOrder({ customerEmail: buyer }) // an earlier guest order for the same address
  const s = await eligible(buyer)
  const offer: any = await offerFor(s)
  let logins = 0; const orig = p.login.bind(p); (p as any).login = async (...a: any[]) => { logins++; return (orig as any)(...a) }
  let res
  try { res = await activateBrowserSetup(p, { token: offer.token, password: PW, cookieValue: s.cookie }) } finally { (p as any).login = orig }
  assert.deepEqual(res, { ok: true, orderNumber: s.order.orderNumber })
  assert.equal(logins, 0, 'nobody is signed in')
  const c = await getC(s.customerId)
  assert.deepEqual([c.passwordSet, c.emailVerified], [true, false], 'email stays unverified')
  assert.ok(c.setupCompletedAt)
  assert.equal(await loginWorks(buyer, PW), true, 'they can log in themselves')
  const o = await getO(s.orderId)
  assert.deepEqual([o.customerType, o.linkVersion], ['account', (s.order.linkVersion ?? 1) + 1], 'this order is the account\'s; its old private link is cancelled')
  const old = await getO(older.id)
  assert.equal(old.customer ?? null, null, 'older orders are NOT linked before the email is verified')
  assert.equal(old.customerType, 'guest')
  assert.equal((await rows(s.orderId)).filter((r) => !r.revokedAt && !r.consumedAt).length, 0, 'every code for this account is dead')
})

test('T31 a one-time code alone is not enough: without this order\'s proof the activation is refused and the code is NOT used up', async () => {
  const s = await eligible(); const other = await eligible()
  const offer: any = await offerFor(s)
  for (const cookieValue of [null, '', other.cookie]) {
    assert.deepEqual(await activateBrowserSetup(p, { token: offer.token, password: PW, cookieValue }), { ok: false, reason: 'invalid' })
  }
  const c = await getC(s.customerId); assert.deepEqual([c.passwordSet, c.emailVerified], [false, false])
  assert.equal(await loginWorks(s.buyer, PW), false)
  assert.ok(await tok.checkSetupToken(p, 'browser_setup', offer.token), 'still usable by the real browser')
  assert.equal((await activateBrowserSetup(p, { token: offer.token, password: PW, cookieValue: s.cookie })).ok, true)
})

test('T31 a code and proof for one account/order never activate another', async () => {
  const a = await eligible(); const b = await eligible()
  const offerA: any = await offerFor(a)
  // B's browser holds B's proof but A's code is submitted.
  assert.equal((await activateBrowserSetup(p, { token: offerA.token, password: PW, cookieValue: b.cookie })).ok, false)
  for (const s of [a, b]) assert.equal((await getC(s.customerId)).passwordSet, false)
  assert.equal(await loginWorks(b.buyer, PW), false)
})

test('T31 a used, expired, wrong-purpose or invented code is refused', async () => {
  const s = await eligible()
  const offer: any = await offerFor(s)
  assert.equal((await activateBrowserSetup(p, { token: offer.token, password: PW, cookieValue: s.cookie })).ok, true)
  assert.deepEqual(await activateBrowserSetup(p, { token: offer.token, password: 'Another-Pass-77', cookieValue: s.cookie }), { ok: false, reason: 'invalid' }, 'reuse')

  const e = await eligible(); const ex: any = await offerFor(e)
  const [row] = await rows(e.orderId, 'browser_setup')
  await p.update({ collection: 'account-setup-tokens', id: row.id, data: { expiresAt: new Date(Date.now() - 1000).toISOString() } })
  assert.deepEqual(await activateBrowserSetup(p, { token: ex.token, password: PW, cookieValue: e.cookie }), { ok: false, reason: 'invalid' }, 'expired')

  const w = await eligible()
  const { token: emailCode } = await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: w.customerId, orderId: w.orderId })
  assert.equal((await activateBrowserSetup(p, { token: emailCode, password: PW, cookieValue: w.cookie })).ok, false, 'an emailed code is not a browser code')
  assert.equal((await activateBrowserSetup(p, { token: 'A'.repeat(43), password: PW, cookieValue: w.cookie })).ok, false)
  assert.equal((await getC(w.customerId)).passwordSet, false)
})

test('T31 a weak password is refused and the code is not used up; the policy also checks the account\'s own email', async () => {
  const s = await eligible()
  const offer: any = await offerFor(s)
  const local = s.buyer.split('@')[0]
  const r: any = await activateBrowserSetup(p, { token: offer.token, password: `${local[0].toUpperCase()}${local.slice(1)}-Strong-Pw!`, cookieValue: s.cookie })
  assert.equal(r.ok, false); assert.equal(r.reason, 'weak'); assert.match(r.message, /email name/i)
  assert.equal((await getC(s.customerId)).passwordSet, false)
  assert.ok(await tok.checkSetupToken(p, 'browser_setup', offer.token))
})

test('T31 two simultaneous submissions: exactly one wins', async () => {
  const s = await eligible()
  const offer: any = await offerFor(s)
  const results = await Promise.all([1, 2, 3].map((i) => activateBrowserSetup(p, { token: offer.token, password: PW + i, cookieValue: s.cookie })))
  assert.equal(results.filter((r) => r.ok).length, 1)
  assert.equal((await getC(s.customerId)).passwordSet, true)
})

// ---------------- the two paths together ----------------
test('Group B the email link and the browser code are separate: one does not use up or unlock the other, and after activation the email link is dead', async () => {
  const s = await eligible()
  const { token: emailCode } = await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: s.customerId, orderId: s.orderId })
  const offer: any = await offerFor(s)
  assert.ok(await tok.checkSetupToken(p, 'email_setup', emailCode), 'showing the form did not touch the emailed link')
  // The emailed-link action (T25) refuses a browser code.
  const fd = new FormData(); fd.set('token', offer.token); fd.set('password', PW); fd.set('confirm', PW)
  const out: any = await setupPasswordAction(null, fd).catch((e: any) => ({ redirect: String(e?.digest ?? '') }))
  assert.ok(out?.message, 'refused with a safe message'); assert.equal((await getC(s.customerId)).passwordSet, false)

  assert.equal((await activateBrowserSetup(p, { token: offer.token, password: PW, cookieValue: s.cookie })).ok, true)
  const fd2 = new FormData(); fd2.set('token', emailCode); fd2.set('password', 'Different-Pass-12'); fd2.set('confirm', 'Different-Pass-12')
  const out2: any = await setupPasswordAction(null, fd2).catch((e: any) => ({ redirect: String(e?.digest ?? '') }))
  assert.ok(out2?.message, 'the emailed link no longer works')
  assert.equal(await loginWorks(s.buyer, PW), true); assert.equal(await loginWorks(s.buyer, 'Different-Pass-12'), false)
  assert.equal((await getC(s.customerId)).emailVerified, false, 'still unverified: an unused emailed link proved nothing')
})

test('Group B no raw browser code is stored anywhere', async () => {
  const s = await eligible()
  const offer: any = await offerFor(s)
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(process.env.DATABASE_URI!.replace(/^file:/, ''), { readOnly: true })
  try {
    for (const t of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as any[]) {
      const dump = JSON.stringify(db.prepare(`SELECT * FROM "${t.name}"`).all(), (_k, v) => (typeof v === 'bigint' ? String(v) : v))
      assert.ok(!dump.includes(offer.token), `not in ${t.name}`)
    }
  } finally { db.close() }
})
