// T25: choosing a password from the emailed setup link (page checks + server action).
// Run: node --import tsx --test tests/account-password-setup.test.mts
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { startHarness } from './helpers/harness.mts'

process.env.RESEND_API_KEY = 'local-fixture'
const h = await startHarness()
const { p } = h
const tok = await import('../src/lib/setupTokens.ts')
const { orderToken, verifyOrderToken } = await import('../src/lib/orderToken.ts')
const { ensureConsentAccount } = await import('../src/lib/customer.ts')
const { setupPasswordAction } = await import('../src/app/actions/account.ts')
const { default: SetupPage } = await import('../src/app/(frontend)/account/setup/page.tsx')
after(async () => { await h.stop() })

let n = 0
const email = () => `setup${++n}@example.org`
const PW = 'Brightly-Lit-9'
const { hold } = await h.product(500)
const NOW = () => new Date().toISOString()

async function paidOrder(extra: Record<string, any> = {}, paid = true) {
  const order = await hold({ customerEmail: email(), ...extra }, 1)
  if (!paid) return order
  return p.update({ collection: 'orders', id: order.id, data: { status: 'paid', paidAt: NOW(), amountPaid: order.total }, context: { stockHandled: true } })
}
/** A T24 result: paid order, consent given, account made (password not chosen), plus an email setup code. */
async function eligible(buyer = email()) {
  const o0 = await paidOrder({ customerEmail: buyer, accountOptIn: true, accountOptInAt: NOW() })
  const r: any = await ensureConsentAccount(p, o0.id)
  assert.equal(r.status, 'created')
  const { token } = await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: r.customerId, orderId: o0.id })
  return { buyer, orderId: o0.id as number, customerId: r.customerId as number, token }
}
const getC = (id: any) => p.findByID({ collection: 'customers', id, depth: 0 }) as Promise<any>
const getO = (id: any) => p.findByID({ collection: 'orders', id, depth: 0 }) as Promise<any>
const rowFor = async (token: string, purpose = 'email_setup') =>
  (await p.find({ collection: 'account-setup-tokens', depth: 0, limit: 1, where: { tokenHash: { equals: (await import('../src/lib/orderToken.ts')).hashSetupToken(purpose, token) } } })).docs[0] as any

type Out = { state: any; redirect: string | null }
async function submit(token: string, password = PW, confirm = password): Promise<Out> {
  const fd = new FormData()
  fd.set('token', token); fd.set('password', password); fd.set('confirm', confirm)
  try { return { state: await setupPasswordAction(null, fd), redirect: null } } catch (e: any) {
    const d = String(e?.digest ?? '')
    if (d.startsWith('NEXT_REDIRECT')) return { state: null, redirect: d.split(';')[2] }
    throw e
  }
}
const loginWorks = async (e: string, pw: string) => { try { return Boolean((await p.login({ collection: 'customers', data: { email: e, password: pw } }) as any)?.token) } catch { return false } }
const refused = (o: Out) => { assert.equal(o.redirect, null); assert.ok(o.state?.message, 'a safe message is shown') }

test('T25 a valid link sets the password, activates the account, and never signs anyone in (1-7, 22)', async () => {
  const s = await eligible()
  let logins = 0; const orig = p.login.bind(p); (p as any).login = async (...a: any[]) => { logins++; return (orig as any)(...a) }
  const out = await submit(s.token)
  ;(p as any).login = orig
  assert.equal(out.redirect, '/account/login')
  assert.equal(logins, 0, 'no automatic login or session')
  const c = await getC(s.customerId)
  assert.equal(c.passwordSet, true); assert.ok(c.setupCompletedAt); assert.equal(c.emailVerified, true)
  assert.equal(await loginWorks(s.buyer, PW), true, 'normal login works')
  const before = 1
  const o = await getO(s.orderId)
  assert.equal(o.customerType, 'account'); assert.equal(o.linkVersion, before + 1)
  assert.equal((await rowFor(s.token)).consumedAt != null, true)
})

test('T25 older paid guest orders join and their private links stop working; unpaid ones stay unlinked (8-10)', async () => {
  const buyer = email()
  const old1 = await paidOrder({ customerEmail: buyer }); const old2 = await paidOrder({ customerEmail: buyer })
  const unpaid = await paidOrder({ customerEmail: buyer }, false)
  const s = await eligible(buyer)
  assert.equal((await submit(s.token)).redirect, '/account/login')
  for (const old of [old1, old2]) {
    const o = await getO(old.id)
    assert.equal(String(o.customer?.id ?? o.customer), String(s.customerId)); assert.equal(o.customerType, 'account')
    assert.equal(o.linkVersion, 2)
    assert.equal(verifyOrderToken(o.orderNumber, o.linkVersion, orderToken(o.orderNumber, 1)), false, 'old tracking link is dead')
  }
  const u = await getO(unpaid.id)
  assert.equal(u.customer ?? null, null); assert.equal(u.customerType === 'account', false); assert.equal(u.linkVersion ?? 1, 1)
})

test('T25 a refunded current order cannot activate, and the code is not used up (11)', async () => {
  const s = await eligible()
  await p.update({ collection: 'orders', id: s.orderId, data: { status: 'refunded' }, context: { stockHandled: true } })
  refused(await submit(s.token))
  const c = await getC(s.customerId); assert.equal(c.passwordSet, false); assert.equal(c.emailVerified, false)
  assert.equal((await rowFor(s.token)).consumedAt ?? null, null)
})

test('T25 wrong purpose, expired, revoked and replayed codes are refused (12-15)', async () => {
  const s = await eligible()
  const b = await tok.issueSetupToken(p, { purpose: 'browser_setup', customerId: s.customerId, orderId: s.orderId })
  refused(await submit(b.token))
  assert.equal((await getC(s.customerId)).passwordSet, false)

  const s2 = await eligible()
  const old = await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: s2.customerId, orderId: s2.orderId, now: Date.now() - 25 * 3600_000 })
  refused(await submit(old.token)) // the newest code for the same customer and order replaced s2.token; this one is also expired

  const s3 = await eligible()
  await tok.revokeSetupTokens(p, { customerId: s3.customerId })
  refused(await submit(s3.token))

  const s4 = await eligible()
  assert.equal((await submit(s4.token)).redirect, '/account/login')
  refused(await submit(s4.token, 'Another-Pass-77'))
  assert.equal(await loginWorks(s4.buyer, PW), true); assert.equal(await loginWorks(s4.buyer, 'Another-Pass-77'), false)
})

test('T25 a code for one customer cannot be used with another customer\'s order (16)', async () => {
  const a = await eligible(); const b = await eligible()
  const mixed = await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: a.customerId, orderId: b.orderId })
  refused(await submit(mixed.token))
  assert.equal((await getC(a.customerId)).passwordSet, false); assert.equal((await getC(b.customerId)).passwordSet, false)
})

test('T25 an existing account password is never overwritten (17)', async () => {
  const e = email()
  const c: any = await p.create({ collection: 'customers', data: { email: e, password: 'Original-Pass-1', emailVerified: true } })
  const o = await paidOrder({ customerEmail: e, accountOptIn: true, accountOptInHandledAt: NOW(), customer: c.id })
  const { token } = await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: c.id, orderId: o.id })
  refused(await submit(token))
  assert.equal(await loginWorks(e, 'Original-Pass-1'), true); assert.equal(await loginWorks(e, PW), false)
})

test('T25 an account without the T24 conditions cannot activate (18)', async () => {
  // no opt-in on the order
  const e1 = email()
  const c1: any = await p.create({ collection: 'customers', data: { email: e1, password: 'Random-Secret-1x', passwordSet: false, accountOrigin: 'order_opt_in' } })
  const o1 = await paidOrder({ customerEmail: e1, customer: c1.id })
  refused(await submit((await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: c1.id, orderId: o1.id })).token))
  // opted in but never handled by T24
  const e2 = email()
  const c2: any = await p.create({ collection: 'customers', data: { email: e2, password: 'Random-Secret-2x', passwordSet: false, accountOrigin: 'order_opt_in' } })
  const o2 = await paidOrder({ customerEmail: e2, customer: c2.id, accountOptIn: true })
  refused(await submit((await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: c2.id, orderId: o2.id })).token))
  // order email differs from the account email
  const e3 = email()
  const c3: any = await p.create({ collection: 'customers', data: { email: e3, password: 'Random-Secret-3x', passwordSet: false, accountOrigin: 'order_opt_in' } })
  const o3 = await paidOrder({ customerEmail: email(), customer: c3.id, accountOptIn: true, accountOptInHandledAt: NOW() })
  refused(await submit((await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: c3.id, orderId: o3.id })).token))
  for (const c of [c1, c2, c3]) assert.equal((await getC(c.id)).passwordSet, false)
})

test('T25 two simultaneous submissions: exactly one succeeds (19)', async () => {
  const s = await eligible()
  const pws = ['Race-Winner-A1x', 'Race-Winner-B2x', 'Race-Winner-C3x', 'Race-Winner-D4x']
  const outs = await Promise.all(pws.map((pw) => submit(s.token, pw)))
  assert.equal(outs.filter((o) => o.redirect === '/account/login').length, 1)
  const works = (await Promise.all(pws.map((pw) => loginWorks(s.buyer, pw)))).filter(Boolean).length
  assert.equal(works, 1)
  assert.equal((await getO(s.orderId)).linkVersion, 2, 'the order was switched once')
})

test('T25 opening the page checks the code but never uses it (20)', async () => {
  const s = await eligible()
  const find = (node: any): boolean => !!node && typeof node === 'object' && (node.type?.name === 'SetupForm' || [].concat(node.props?.children ?? []).some(find))
  for (let i = 0; i < 3; i++) {
    const el: any = await SetupPage({ searchParams: Promise.resolve({ token: s.token }) })
    assert.ok(find(el), 'the form is shown for a good link')
  }
  assert.ok(await tok.checkSetupToken(p, 'email_setup', s.token))
  assert.equal((await rowFor(s.token)).consumedAt ?? null, null)
  assert.equal((await getC(s.customerId)).passwordSet, false)
  const bad: any = await SetupPage({ searchParams: Promise.resolve({ token: 'a'.repeat(43) }) })
  assert.equal(find(bad), false)
  assert.equal((await submit(s.token)).redirect, '/account/login', 'the link still works afterwards')
})

test('T25 bad input and a failure half-way leave nothing half done, and the link still works (21)', async () => {
  const s = await eligible()
  refused(await submit(s.token, 'Valid-8x!', 'Valid-8x!')) // 9 characters: below the 12 minimum
  refused(await submit(s.token, 'nouppercase-pass-9', 'nouppercase-pass-9'))
  refused(await submit(s.token, 'Password-Password-1!', 'Password-Password-1!')) // too common
  refused(await submit(s.token, PW, PW + 'x'))
  assert.equal((await rowFor(s.token)).consumedAt ?? null, null, 'rejected input does not use the code')

  const realUpdate = p.update.bind(p)
  ;(p as any).update = async (args: any) => { if (args?.collection === 'orders' && String(args.id) === String(s.orderId)) throw new Error('boom'); return (realUpdate as any)(args) }
  let out: Out
  try { out = await submit(s.token) } finally { (p as any).update = realUpdate }
  refused(out)
  const c = await getC(s.customerId)
  assert.deepEqual([c.passwordSet, c.emailVerified, c.setupCompletedAt ?? null], [false, false, null])
  assert.equal((await getO(s.orderId)).customerType, 'guest')
  assert.equal((await rowFor(s.token)).consumedAt ?? null, null, 'the code was not used up')
  assert.equal(await loginWorks(s.buyer, PW), false)
  assert.equal((await submit(s.token)).redirect, '/account/login', 'a retry then succeeds')
})

test('T25 staff password policy applies, including a password built from the account\'s own email name (rolls back, code kept)', async () => {
  const s = await eligible()
  const local = s.buyer.split('@')[0]
  const out = await submit(s.token, `${local[0].toUpperCase()}${local.slice(1)}-Strong-Pw!`)
  refused(out)
  assert.match(out.state.message, /email name/i)
  assert.equal((await getC(s.customerId)).passwordSet, false)
  assert.equal((await rowFor(s.token)).consumedAt ?? null, null)
  assert.equal((await submit(s.token)).redirect, '/account/login', 'a compliant password then works')
})
