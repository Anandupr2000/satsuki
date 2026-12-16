// T33: staff resend of the account setup link.
// Run: node --import tsx --test tests/staff-setup-resend.test.mts
// Throw-away SQLite, a fake mail provider, no network, no real data.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

const rnd = () => randomUUID().replace(/-/g, '').slice(0, 20)
Object.assign(process.env, { RESEND_API_KEY: 'local-fixture', STRIPE_SECRET_KEY: 'sk_test_t33' + rnd(), STRIPE_WEBHOOK_SECRET: 'whsec_t33' + rnd(), CRON_SECRET: randomUUID() })
const { startHarness } = await import('./helpers/harness.mts')
const h = await startHarness()
const { p } = h
const tok = await import('../src/lib/setupTokens.ts')
const { afterOrderCreated } = await import('../src/lib/order.ts')
const { findCustomerByEmail } = await import('../src/lib/customer.ts')
const { hashSetupToken } = await import('../src/lib/orderToken.ts')
const { resendSetupLink, RESEND_MAX_PER_DAY } = await import('../src/lib/setupResend.ts')
const { customerEndpoints } = await import('../src/lib/customerEndpoints.ts')
const { installAuditSink } = await import('../src/lib/rbac/audit.ts')
const { installAuditStore } = await import('../src/lib/rbac/audit-store/install.ts')

const mails: { to: string[]; subject: string; text: string; html: string }[] = []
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
const email = () => `t33buyer${++n}-${rnd()}@example.org`
const { hold } = await h.product(500)
const MIN = 60_000
const later = () => Date.now() + 11 * MIN // past the 10 minute cooldown that the receipt link itself starts
const mkStaff = async (role: string) => ({ ...(await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: `staff-${rnd()}@example.org`, password: 'Tq7#vLm9-Xe2!f' + rnd(), role } as any })), collection: 'users' as const })
const superAdmin = await mkStaff('superAdmin')
const storeManager = await mkStaff('storeManager')
const orderManager = await mkStaff('orderManager')
const contentManager = await mkStaff('contentManager')
const financeManager = await mkStaff('financeManager')

async function optedInAccount(extraOrder: Record<string, any> = {}) {
  const buyer = email()
  const order = await hold({ customerEmail: buyer, accountOptIn: true, accountOptInAt: new Date().toISOString(), ...extraOrder }, 1)
  await p.update({ collection: 'orders', id: order.id, data: { status: 'paid', paidAt: new Date().toISOString(), amountPaid: order.total }, context: { stockHandled: true } })
  await afterOrderCreated(p, order) // the normal path: account made, first setup email sent
  const customer: any = await findCustomerByEmail(p, buyer)
  assert.ok(customer, 'account was made')
  return { buyer, order: await h.read(order.id), customer }
}
const rows = async (orderId: any) => (await p.find({ collection: 'account-setup-tokens', depth: 0, limit: 100, sort: 'createdAt', where: { order: { equals: orderId } } })).docs as any[]
const linkOf = (m: { text: string }) => m.text.match(/\/account\/setup\?token=([A-Za-z0-9_-]{43})/)?.[1] ?? null
const mailsTo = (to: string) => mails.filter((m) => m.to.includes(to))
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
const auditRows = async () => (await p.find({ collection: 'audit-log' as any, depth: 0, limit: 200, overrideAccess: true, where: { action: { equals: 'customer.setupLink.resend' } } as any })).docs as any[]

test('T33 1 eligible account: super admin resend sends the existing setup email; replacement is hashed, bound, 24h; old link replaced only after delivery', async () => {
  const { buyer, order, customer } = await optedInAccount()
  const firstRaw = linkOf(mailsTo(buyer)[0])!
  assert.ok(firstRaw)
  const before = (await rows(order.id)).length
  const now = later()
  const out = await resendSetupLink(p, superAdmin, customer.id, { now })
  assert.equal(out.status, 'sent')
  const sent = mailsTo(buyer)
  assert.equal(sent.length, 2)
  const raw = linkOf(sent[1])!
  assert.ok(raw && raw !== firstRaw)
  const all = await rows(order.id)
  assert.equal(all.length, before + 1)
  const fresh = all.find((r) => r.tokenHash === hashSetupToken('email_setup', raw))
  assert.ok(fresh, 'only the hash of the new code is stored')
  assert.equal(fresh.purpose, 'email_setup')
  assert.equal(String(typeof fresh.customer === 'object' ? fresh.customer.id : fresh.customer), String(customer.id))
  assert.equal(String(typeof fresh.order === 'object' ? fresh.order.id : fresh.order), String(order.id))
  const life = new Date(fresh.expiresAt).getTime() - now
  assert.ok(life > 23.9 * 3600_000 && life <= 24 * 3600_000 + 60_000)
  // The old link was replaced because delivery succeeded; the new one is the only live code.
  assert.equal(await tok.checkSetupToken(p, 'email_setup', firstRaw), null)
  assert.ok(await tok.checkSetupToken(p, 'email_setup', raw, { customerId: customer.id }))
  // Bound to purpose: the same string is not a browser code.
  assert.equal(await tok.checkSetupToken(p, 'browser_setup', raw), null)
  // The account is untouched.
  const c: any = await p.findByID({ collection: 'customers', id: customer.id, depth: 0 })
  assert.deepEqual([c.passwordSet, c.emailVerified, c.accountOrigin], [false, false, 'order_opt_in'])
  // No raw code in any table, in the audit log, or in what was printed.
  assert.equal(dbContains(raw), false)
  assert.equal(printed.some((l) => l.includes(raw)), false)
  // The new code is single use.
  assert.ok(await tok.consumeSetupToken(p, 'email_setup', raw))
  assert.equal(await tok.consumeSetupToken(p, 'email_setup', raw), null)
})

test('T33 2 authorization: store manager may; other roles, shoppers and visitors may not (and nothing is sent)', async () => {
  const { buyer, customer } = await optedInAccount()
  const sentBefore = mails.length
  assert.equal((await resendSetupLink(p, orderManager, customer.id, { now: later() })).status, 'forbidden')
  assert.equal((await resendSetupLink(p, contentManager, customer.id, { now: later() })).status, 'forbidden')
  assert.equal((await resendSetupLink(p, financeManager, customer.id, { now: later() })).status, 'forbidden')
  assert.equal((await resendSetupLink(p, null, customer.id, { now: later() })).status, 'forbidden')
  assert.equal((await resendSetupLink(p, { ...customer, collection: 'customers' }, customer.id, { now: later() })).status, 'forbidden')
  assert.equal((await resendSetupLink(p, { ...storeManager, role: 'storeManager', status: 'inactive' }, customer.id, { now: later() })).status, 'forbidden')
  assert.equal(mails.length, sentBefore)
  assert.equal((await resendSetupLink(p, storeManager, customer.id, { now: later() })).status, 'sent')
  assert.equal(mailsTo(buyer).length, 2)
  assert.equal((await resendSetupLink(p, superAdmin, 'not an id!', { now: later() })).status, 'not_found')
})

test('T33 3 completed, unpaid, refunded and unrelated accounts are rejected; paid-then-cancelled is allowed', async () => {
  // completed setup
  const done = await optedInAccount()
  await p.update({ collection: 'customers', id: done.customer.id, data: { passwordSet: true, setupCompletedAt: new Date().toISOString() } as any })
  assert.equal((await resendSetupLink(p, superAdmin, done.customer.id, { now: later() })).status, 'ineligible')
  // unpaid order that already has a linked account (e.g. data repaired by hand)
  const unpaidBuyer = email()
  const unpaid = await hold({ customerEmail: unpaidBuyer, accountOptIn: true, accountOptInHandledAt: new Date().toISOString() }, 1)
  const uc: any = await p.create({ collection: 'customers', data: { email: unpaidBuyer, password: 'Tq7#vLm9-Xe2!' + rnd(), passwordSet: false, accountOrigin: 'order_opt_in' } as any })
  await p.update({ collection: 'orders', id: unpaid.id, data: { customer: uc.id }, context: { stockHandled: true } })
  assert.equal((await resendSetupLink(p, superAdmin, uc.id, { now: later() })).status, 'ineligible')
  // refunded
  const ref = await optedInAccount()
  await p.update({ collection: 'orders', id: ref.order.id, data: { status: 'refunded' }, context: { stockHandled: true } })
  assert.equal((await resendSetupLink(p, superAdmin, ref.customer.id, { now: later() })).status, 'ineligible')
  // paid, then cancelled: still eligible (owner decision)
  const canc = await optedInAccount()
  await p.update({ collection: 'orders', id: canc.order.id, data: { status: 'cancelled' }, context: { stockHandled: true } })
  assert.equal((await resendSetupLink(p, superAdmin, canc.customer.id, { now: later() })).status, 'sent')
  // self-registered account (not from this flow) and an account without an order
  const self: any = await p.create({ collection: 'customers', data: { email: email(), password: 'Tq7#vLm9-Xe2!' + rnd() } as any })
  assert.equal((await resendSetupLink(p, superAdmin, self.id, { now: later() })).status, 'ineligible')
  assert.equal((await resendSetupLink(p, superAdmin, 987654321, { now: later() })).status, 'not_found')
})

test('T33 4 cooldown: 10 minutes between sends, 5 per 24 hours; refused requests send nothing and add no code', async () => {
  const a = await optedInAccount()
  const mailsBefore = mails.length
  const tooSoon = await resendSetupLink(p, superAdmin, a.customer.id) // the receipt link was made seconds ago
  assert.equal(tooSoon.status, 'cooldown'); assert.ok(tooSoon.retryAt)
  assert.equal(mails.length, mailsBefore); assert.equal((await rows(a.order.id)).length, 1)
  assert.equal((await resendSetupLink(p, superAdmin, a.customer.id, { now: later() })).status, 'sent')
  assert.equal((await resendSetupLink(p, superAdmin, a.customer.id)).status, 'cooldown') // right after a staff resend
  // daily cap
  const b = await optedInAccount()
  for (let i = 1; i < RESEND_MAX_PER_DAY; i++) await tok.issueSetupToken(p, { purpose: 'email_setup', customerId: b.customer.id, orderId: b.order.id, keepExisting: true })
  assert.equal((await rows(b.order.id)).length, RESEND_MAX_PER_DAY)
  const capped = await resendSetupLink(p, superAdmin, b.customer.id, { now: later() })
  assert.equal(capped.status, 'cooldown')
  assert.ok(new Date(capped.retryAt!).getTime() > Date.now() + 23 * 3600_000, 'next attempt is about a day after the oldest of the five')
  // two clicks at once: one goes through, the other is told it is busy
  const c = await optedInAccount()
  const both = await Promise.all([resendSetupLink(p, superAdmin, c.customer.id, { now: later() }), resendSetupLink(p, superAdmin, c.customer.id, { now: later() })])
  assert.deepEqual(both.map((x) => x.status).sort(), ['busy', 'sent'])
})

test('T33 5 provider failure: the earlier link keeps working, the new code is cancelled, failure is audited', async () => {
  const a = await optedInAccount()
  const oldRaw = linkOf(mailsTo(a.buyer)[0])!
  failSends = true
  try {
    const out = await resendSetupLink(p, superAdmin, a.customer.id, { now: later() })
    assert.equal(out.status, 'email_failed')
  } finally { failSends = false }
  assert.ok(await tok.checkSetupToken(p, 'email_setup', oldRaw, { customerId: a.customer.id }), 'the link already delivered is not invalidated')
  const all = await rows(a.order.id)
  assert.equal(all.length, 2)
  assert.equal(all.filter((r) => !r.revokedAt && !r.consumedAt).length, 1, 'only the original is still usable')
  assert.equal((await findCustomerByEmail(p, a.buyer)).passwordSet, false)
  const failed = (await auditRows()).filter((r) => r.outcome === 'failed')
  assert.ok(failed.length >= 1)
  assert.equal(JSON.stringify(failed).includes(oldRaw), false)
  assert.equal(printed.some((l) => l.includes(oldRaw)), false)
})

test('T33 6 audit fails closed: with no audit store nothing is issued or sent', async () => {
  const a = await optedInAccount()
  const mailsBefore = mails.length, rowsBefore = (await rows(a.order.id)).length
  installAuditSink(null)
  try {
    assert.equal((await resendSetupLink(p, superAdmin, a.customer.id, { now: later() })).status, 'audit_unavailable')
  } finally { await installAuditStore(p) }
  assert.equal(mails.length, mailsBefore); assert.equal((await rows(a.order.id)).length, rowsBefore)
  // and with the store back, the success is recorded without the address, order link or code
  const ok = await resendSetupLink(p, superAdmin, a.customer.id, { now: later() })
  assert.equal(ok.status, 'sent')
  const stored = await auditRows()
  assert.ok(stored.some((r) => r.outcome === 'success'), 'the requested action is recorded')
  const text = JSON.stringify(stored)
  assert.equal(text.includes(a.buyer), false, 'no email address in the audit log')
  assert.equal(/\/account\/setup|token/i.test(text.replace(/tokenHash/g, '')), false, 'no link or code in the audit log')
})

test('T33 7 REST endpoint: authorized staff only, safe body, and Payload\'s own login/reset endpoints are closed', async () => {
  const find = (path: string) => customerEndpoints.find((e) => e.path === path)!
  for (const path of ['/login', '/forgot-password', '/reset-password', '/unlock', '/refresh-token']) {
    const res: Response = await find(path).handler({ payload: p } as any) as any
    assert.equal(res.status, 404, path)
  }
  const a = await optedInAccount()
  const call = async (user: any) => {
    const res: Response = await find('/:id/resend-setup').handler({ payload: p, user, routeParams: { id: String(a.customer.id) }, headers: new Headers() } as any) as any
    return { status: res.status, text: await res.text() }
  }
  assert.equal((await call(undefined)).status, 403)
  assert.equal((await call(contentManager)).status, 403)
  const cooldown = await call(superAdmin) // the receipt was just sent, so this one is on cooldown
  assert.equal(cooldown.status, 429)
  const raw = linkOf(mailsTo(a.buyer)[0])!
  assert.equal(cooldown.text.includes(raw), false); assert.equal(/token|hash/i.test(cooldown.text), false)
})
