// B08: shared approvals + staff email change (request, review, verify), notification integration.
// Run: node --import tsx --test --test-force-exit tests/staff-approvals.test.mts
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { handleEndpoints } from 'payload'
import { startHarness } from './helpers/harness.mts'

process.env.RESEND_API_KEY = 'local-fixture'
const h = await startHarness()
const { p } = h
const A = await import('../src/lib/rbac/staffApprovals.ts')
const { installAuditSink, MemoryAuditSink } = await import('../src/lib/rbac/audit.ts')
const { list } = await import('../src/lib/notify/core.ts')
const { payloadNotify } = await import('../src/lib/notify/payloadStore.ts')
const { flushBackground } = await import('../src/lib/rbac/tx.ts')
const sink = new MemoryAuditSink()
const mails: { to: string; subject: string; text: string }[] = []
const deliver = async (to: string, subject: string, text: string) => { mails.push({ to, subject, text }); return true }
const realFetch = globalThis.fetch
globalThis.fetch = (async (_u: any, o: any) => { const b = JSON.parse(String(o.body)); mails.push({ to: [].concat(b.to).join(','), subject: b.subject, text: b.text }); return Response.json({ id: 'x' }) }) as any
after(async () => { globalThis.fetch = realFetch; installAuditSink(null); await h.stop() })
await p.updateGlobal({ slug: 'email-settings', data: { provider: 'resend', senderEmail: 'store@example.org' } })
installAuditSink(sink)

const GOOD = 'Tq7#vLm9-Xe2!ok'
let n = 0
const SVC = { staffService: true, generatedSecret: true }
const mk = async (role: string) => { const u: any = await p.create({ collection: 'users', context: SVC, data: { email: `ap${++n}@example.org`, password: GOOD, role } as any }); return { ...u, collection: 'users' } }
const row = async (id: any) => (await p.findByID({ collection: 'users', id, depth: 0 })) as any
const appr = async (id: any) => (await p.findByID({ collection: 'staff-approvals' as any, id, depth: 0, overrideAccess: true })) as any
const tokenIn = (m?: { text: string }) => m!.text.match(/token=([A-Za-z0-9_-]{43})/)![1]
const code = async (pr: Promise<unknown>) => { try { await pr; return 'ok' } catch (e: any) { return e.code ?? e.message } }
const rest = (route: string, body?: any, headers: Record<string, string> = {}, method = 'POST') =>
  handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api/users' + route, { method, headers: { 'content-type': 'application/json', ...headers }, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) }) })
const settle = async () => { await flushBackground(); await new Promise((r) => setTimeout(r, 50)) }
const lastTo = (to: string) => [...mails].reverse().find((m) => m.to === to)
const events = (action: string) => sink.list().filter((e: any) => e.action === action) as any[]
const D = { deliver }

const sa1 = await mk('superAdmin'), sa2 = await mk('superAdmin')

test('direct changes of a staff email stay refused for everyone, including the service flag alone', async () => {
  const u = await mk('orderManager')
  await assert.rejects(p.update({ collection: 'users', id: u.id, data: { email: 'new@example.org' } as any, user: u, overrideAccess: false }), /needs approval/)
  await assert.rejects(p.update({ collection: 'users', id: u.id, data: { email: 'new@example.org' } as any, user: sa1, overrideAccess: false }), /needs approval/)
  await assert.rejects(p.update({ collection: 'users', id: u.id, data: { email: 'new@example.org' } as any, context: { staffService: true }, overrideAccess: true }), /needs approval/)
  assert.equal((await row(u.id)).email, u.email)
})

test('request: needs a reason and a free address; opens one pending item, notifies, audits (domain only)', async () => {
  const u = await mk('orderManager')
  assert.equal(await code(A.requestEmailChange(p, u, { newEmail: 'not-an-email', reason: 'because I moved' }, D)), 'BAD_EMAIL')
  assert.equal(await code(A.requestEmailChange(p, u, { newEmail: 'x@example.org', reason: '' }, D)), 'REASON_REQUIRED')
  assert.equal(await code(A.requestEmailChange(p, u, { newEmail: u.email.toUpperCase(), reason: 'because I moved' }, D)), 'SAME_EMAIL')
  assert.equal(await code(A.requestEmailChange(p, u, { newEmail: sa1.email, reason: 'because I moved' }, D)), 'EMAIL_TAKEN')
  assert.equal(await code(A.requestEmailChange(p, { id: 9999, collection: 'customers' }, { newEmail: 'x@example.org', reason: 'because I moved' }, D)), 'FORBIDDEN')
  const r = await A.requestEmailChange(p, u, { newEmail: 'moved1@example.net', reason: 'Left the old company' }, D)
  await settle()
  const a = await appr(r.id)
  assert.equal(a.status, 'pending'); assert.equal(a.newEmail, 'moved1@example.net'); assert.equal(a.oldEmail, u.email)
  assert.ok(new Date(a.expiresAt).getTime() > Date.now())
  const ev = events('staff.emailChange.request').pop()
  assert.equal(ev.after.newDomain, 'example.net'); assert.ok(!JSON.stringify(ev).includes('moved1'))
  assert.ok(mails.some((m) => m.subject.includes('approval is waiting') && !m.text.includes('moved1')), 'other Super Admins are told, without the address')
  assert.ok(!mails.some((m) => m.subject.includes('approval is waiting') && m.to === u.email))
  // the user's own address is unchanged
  assert.equal((await row(u.id)).email, u.email)
})

test('a new request replaces the open one; the old approval link stops working', async () => {
  const u = await mk('storeManager')
  const r1 = await A.requestEmailChange(p, u, { newEmail: 'rep1@example.net', reason: 'first choice' }, D)
  await A.approveEmailChange(p, sa1, r1.id, {}, D)
  const t1 = tokenIn(lastTo('rep1@example.net'))
  const r2 = await A.requestEmailChange(p, u, { newEmail: 'rep2@example.net', reason: 'changed my mind' }, D)
  assert.equal((await appr(r1.id)).status, 'cancelled')
  assert.deepEqual(await A.completeEmailChange(p, { token: t1 }, D), { ok: false, reason: 'invalid' })
  assert.equal((await appr(r2.id)).status, 'pending')
  assert.equal((await row(u.id)).email, u.email)
})

test('approval authority: not the requester, not other roles, not a stale or revoked account; no changes then', async () => {
  const u = await mk('orderManager'); const sa3 = await mk('superAdmin')
  const r = await A.requestEmailChange(p, u, { newEmail: 'auth1@example.net', reason: 'rename policy' }, D)
  for (const who of [u, await mk('storeManager'), await mk('financeManager'), await mk('contentManager')]) assert.match(await code(A.approveEmailChange(p, who, r.id, {}, D)), /staff\.manage|permission|Forbidden|denied|not allowed/i)
  assert.equal(await code(A.approveEmailChange(p, { ...sa1, status: 'inactive' }, r.id, {}, D)) === 'ok', false)
  assert.equal((await appr(r.id)).status, 'pending')
  // a Super Admin who asks for their own change cannot approve it
  const own = await A.requestEmailChange(p, sa3, { newEmail: 'sa3new@example.net', reason: 'rename policy' }, D)
  assert.equal(await code(A.approveEmailChange(p, sa3, own.id, {}, D)), 'SELF_APPROVAL')
  assert.equal(await code(A.rejectEmailChange(p, sa3, own.id, { note: 'I reject me' }, D)), 'SELF_APPROVAL')
  assert.equal((await appr(own.id)).status, 'pending')
  assert.equal(await code(A.approveEmailChange(p, sa1, 987654, {}, D)), 'NOT_FOUND')
})

test('approve → verify: old address works until verified, new address gets a 24 h single-use link, sessions end, old address is told, audited', async () => {
  const u = await mk('orderManager')
  const r = await A.requestEmailChange(p, u, { newEmail: 'full1@example.net', reason: 'new mailbox' }, D)
  const li: any = await (await rest('/login', { email: u.email, password: GOOD })).json()
  assert.ok(li.token)
  const ap = await A.approveEmailChange(p, sa2, r.id, { note: 'checked with them' }, D)
  assert.equal(ap.emailed, true)
  const a = await appr(r.id)
  assert.equal(a.status, 'approved'); assert.equal(String(a.reviewer?.id ?? a.reviewer), String(sa2.id))
  assert.ok(Math.abs(new Date(a.verifyExpiresAt).getTime() - (Date.now() + 24 * 3600_000)) < 120_000)
  assert.equal((await row(u.id)).email, u.email, 'still the old address')
  assert.ok(!mails.some((m) => m.to === u.email && /token=/.test(m.text)), 'the link goes only to the new address')
  const token = tokenIn(lastTo('full1@example.net'))
  assert.ok((await p.auth({ headers: new Headers({ Authorization: `JWT ${li.token}` }) })).user, 'session still alive before the change')
  assert.deepEqual(await A.completeEmailChange(p, { token }, D), { ok: true })
  assert.equal((await row(u.id)).email, 'full1@example.net')
  assert.equal((await p.auth({ headers: new Headers({ Authorization: `JWT ${li.token}` }) })).user, null, 'sessions revoked')
  assert.equal((await appr(r.id)).status, 'completed')
  assert.ok(lastTo(u.email)?.subject.includes('email address was changed'), 'original address notified')
  assert.ok(!/full1/.test(lastTo(u.email)!.text))
  assert.deepEqual(await A.completeEmailChange(p, { token }, D), { ok: false, reason: 'invalid' }, 'replay refused')
  assert.equal((await (await rest('/login', { email: 'full1@example.net', password: GOOD })).json() as any).token != null, true, 'signs in with the new address')
  assert.equal((await rest('/login', { email: u.email, password: GOOD })).status >= 400, true, 'old address no longer signs in')
  const done = events('staff.emailChange.complete').pop(); assert.equal(done.after.newDomain, 'example.net')
  for (const a of ['request', 'approve']) assert.ok(events('staff.emailChange.' + a).length >= 1)
  assert.ok(!JSON.stringify(sink.list()).includes('full1@'), 'no full address in any audit event')
})

test('reject: needs a note, closes the request, tells the requester, no link ever works', async () => {
  const u = await mk('contentManager')
  const r = await A.requestEmailChange(p, u, { newEmail: 'rej1@example.net', reason: 'new mailbox' }, D)
  assert.equal(await code(A.rejectEmailChange(p, sa1, r.id, { note: '' }, D)), 'REASON_REQUIRED')
  await A.rejectEmailChange(p, sa1, r.id, { note: 'Not our domain' }, D)
  assert.equal((await appr(r.id)).status, 'rejected')
  assert.equal(await code(A.approveEmailChange(p, sa2, r.id, {}, D)), 'NOT_PENDING')
  assert.equal(await code(A.rejectEmailChange(p, sa2, r.id, { note: 'twice again' }, D)), 'NOT_PENDING')
  assert.ok(lastTo(u.email)?.subject.includes('not approved'))
  assert.equal((await row(u.id)).email, u.email)
})

test('expiry: an unreviewed request expires; an unverified approval expires; both are audited and nothing changes', async () => {
  const u = await mk('orderManager')
  const t0 = Date.now()
  const r = await A.requestEmailChange(p, u, { newEmail: 'exp1@example.net', reason: 'new mailbox' }, { ...D, now: t0 })
  assert.equal(await code(A.approveEmailChange(p, sa1, r.id, {}, { ...D, now: t0 + A.REVIEW_WINDOW_MS + 1000 })), 'EXPIRED')
  assert.equal((await appr(r.id)).status, 'expired')
  const r2 = await A.requestEmailChange(p, u, { newEmail: 'exp2@example.net', reason: 'new mailbox' }, { ...D, now: t0 })
  await A.approveEmailChange(p, sa1, r2.id, {}, { ...D, now: t0 + 1000 })
  const token = tokenIn(lastTo('exp2@example.net'))
  assert.deepEqual(await A.completeEmailChange(p, { token }, { ...D, now: t0 + 1000 + A.VERIFY_WINDOW_MS + 1000 }), { ok: false, reason: 'invalid' })
  assert.equal((await appr(r2.id)).status, 'approved', 'not settled until something looks at it')
  assert.ok((await A.expireOverdueApprovals(p, t0 + 1000 + A.VERIFY_WINDOW_MS + 1000)) >= 1)
  assert.equal((await appr(r2.id)).status, 'expired'); assert.equal((await row(u.id)).email, u.email)
  assert.equal(await A.expireOverdueApprovals(p, t0 + 1000 + A.VERIFY_WINDOW_MS + 1000), 0, 'sweep is idempotent')
  assert.ok(events('staff.emailChange.expire').length >= 1)
})

test('revalidation at execution: deactivated account, address taken meanwhile, or changed account all stop the change', async () => {
  const u = await mk('orderManager'); const r = await A.requestEmailChange(p, u, { newEmail: 'rv1@example.net', reason: 'new mailbox' }, D)
  await A.approveEmailChange(p, sa1, r.id, {}, D); const t = tokenIn(lastTo('rv1@example.net'))
  await p.update({ collection: 'users', id: u.id, context: SVC, overrideAccess: true, data: { status: 'inactive' } as any })
  assert.deepEqual(await A.completeEmailChange(p, { token: t }, D), { ok: false, reason: 'invalid' })
  assert.equal((await appr(r.id)).status, 'failed'); assert.equal((await row(u.id)).email, u.email)

  const v = await mk('orderManager'); const r2 = await A.requestEmailChange(p, v, { newEmail: 'rv2@example.net', reason: 'new mailbox' }, D)
  await A.approveEmailChange(p, sa1, r2.id, {}, D); const t2 = tokenIn(lastTo('rv2@example.net'))
  await p.create({ collection: 'users', context: SVC, data: { email: 'rv2@example.net', password: GOOD, role: 'orderManager' } as any }) // someone else takes it
  assert.deepEqual(await A.completeEmailChange(p, { token: t2 }, D), { ok: false, reason: 'invalid' })
  assert.equal((await appr(r2.id)).status, 'failed'); assert.equal((await row(v.id)).email, v.email)

  const w = await mk('orderManager'); const r3 = await A.requestEmailChange(p, w, { newEmail: 'rv3@example.net', reason: 'new mailbox' }, D)
  assert.equal(await code(A.approveEmailChange(p, sa1, r3.id, {}, D)), 'ok')
  // approving again (replay) cannot re-issue
  assert.equal(await code(A.approveEmailChange(p, sa2, r3.id, {}, D)), 'NOT_PENDING')
})

test('the link token cannot be used for anything else, and other tokens cannot complete a change', async () => {
  const u = await mk('orderManager'); const r = await A.requestEmailChange(p, u, { newEmail: 'tk1@example.net', reason: 'new mailbox' }, D)
  assert.deepEqual(await A.completeEmailChange(p, { token: 'x'.repeat(43) }, D), { ok: false, reason: 'invalid' })
  assert.deepEqual(await A.completeEmailChange(p, { token: 'bad' }, D), { ok: false, reason: 'invalid' })
  const { reissueOnboarding, adminTriggerReset } = await import('../src/lib/rbac/staffService.ts')
  void reissueOnboarding
  await adminTriggerReset(p, sa1, u.id, 'check the reset link', D)
  const resetToken = tokenIn(lastTo(u.email))
  await A.approveEmailChange(p, sa1, r.id, {}, D)
  assert.deepEqual(await A.completeEmailChange(p, { token: resetToken }, D), { ok: false, reason: 'invalid' }, 'a reset code is not an email-change code')
  assert.equal((await row(u.id)).email, u.email)
})

test('cancel: only the requester, only while open; an approved link dies with it', async () => {
  const u = await mk('orderManager'); const other = await mk('orderManager')
  const r = await A.requestEmailChange(p, u, { newEmail: 'cn1@example.net', reason: 'new mailbox' }, D)
  assert.equal(await code(A.cancelEmailChange(p, other, r.id)), 'NOT_FOUND')
  assert.equal(await code(A.cancelEmailChange(p, sa1, r.id)), 'NOT_FOUND')
  await A.approveEmailChange(p, sa1, r.id, {}, D); const t = tokenIn(lastTo('cn1@example.net'))
  assert.equal(await code(A.cancelEmailChange(p, u, r.id)), 'ok')
  assert.deepEqual(await A.completeEmailChange(p, { token: t }, D), { ok: false, reason: 'invalid' })
  assert.equal(await code(A.cancelEmailChange(p, u, r.id)), 'NOT_OPEN')
})

test('concurrency: approve and reject at once, or two approvals, give exactly one outcome', async () => {
  const run = async (ops: (() => Promise<unknown>)[]) => {
    const pg = !!(p.db as any).pool
    if (pg) return Promise.allSettled(ops.map((o) => o()))
    const out = []; for (const o of ops) out.push(await Promise.allSettled([o()]).then((r) => r[0])); return out // SQLite has one connection
  }
  const u = await mk('orderManager'); const r = await A.requestEmailChange(p, u, { newEmail: 'cc1@example.net', reason: 'new mailbox' }, D)
  const res = await run([() => A.approveEmailChange(p, sa1, r.id, {}, D), () => A.rejectEmailChange(p, sa2, r.id, { note: 'race to reject' }, D), () => A.approveEmailChange(p, sa2, r.id, {}, D)])
  assert.equal(res.filter((x) => x.status === 'fulfilled').length, 1, JSON.stringify(res.map((x: any) => x.reason?.code)))
  assert.ok(['approved', 'rejected'].includes((await appr(r.id)).status))
  const v = await mk('orderManager'); const r2 = await A.requestEmailChange(p, v, { newEmail: 'cc2@example.net', reason: 'new mailbox' }, D)
  await A.approveEmailChange(p, sa1, r2.id, {}, D); const t = tokenIn(lastTo('cc2@example.net'))
  const vr = await run([() => A.completeEmailChange(p, { token: t }, D), () => A.completeEmailChange(p, { token: t }, D), () => A.completeEmailChange(p, { token: t }, D)]) as any[]
  assert.equal(vr.filter((x) => x.status === 'fulfilled' && x.value.ok).length, 1)
  assert.equal((await row(v.id)).email, 'cc2@example.net')
})

test('My Approvals: tabs follow permission, own requests only for others, addresses hidden from unrelated staff', async () => {
  const u = await mk('orderManager'); const x = await mk('orderManager')
  const r = await A.requestEmailChange(p, u, { newEmail: 'tab1@example.net', reason: 'new mailbox' }, D)
  const review = await A.listApprovals(p, sa2, 'review')
  const item = review.docs.find((d) => String(d.id) === String(r.id))!
  assert.ok(item); assert.equal(item.canReview, true); assert.equal(item.newEmail, 'tab1@example.net')
  assert.equal((await A.listApprovals(p, u, 'review')).docs.length, 0, 'no review tab without authority')
  assert.equal((await A.listApprovals(p, x, 'mine')).docs.length, 0)
  assert.equal((await A.listApprovals(p, x, 'history')).docs.length, 0)
  const mine = (await A.listApprovals(p, u, 'mine')).docs.find((d) => String(d.id) === String(r.id))!
  assert.ok(mine); assert.equal(mine.canCancel, true); assert.equal(mine.canReview, false)
  const ownSa = await A.requestEmailChange(p, sa2, { newEmail: 'tab2@example.net', reason: 'rename policy' }, D)
  assert.ok(!(await A.listApprovals(p, sa2, 'review')).docs.some((d) => String(d.id) === String(ownSa.id)), 'own request is not in my review queue')
  assert.ok((await A.listApprovals(p, sa1, 'review')).docs.some((d) => String(d.id) === String(ownSa.id)))
  await A.cancelEmailChange(p, sa2, ownSa.id)
})

test('notification centre: the approval notice is shared one-per-request, visible only with staff.manage, read state is per person, no secrets', async () => {
  const u = await mk('orderManager')
  const r = await A.requestEmailChange(p, u, { newEmail: 'nt1@example.net', reason: 'new mailbox' }, D)
  const store = payloadNotify(p)
  const forSa = await list(store, sa1, {})
  const mine = forSa.docs.filter((d: any) => d.type === 'approval_requested')
  assert.ok(mine.length >= 1)
  assert.ok(!JSON.stringify(mine).includes('nt1@') && !JSON.stringify(mine).includes('token'))
  const dup = (await p.find({ collection: 'staff-notifications', where: { dedupeKey: { equals: `approval:${r.id}` } } as any, overrideAccess: true })).totalDocs
  assert.equal(dup, 1)
  await assert.rejects(list(store, await mk('storeManager'), {}), /FORBIDDEN|403/)
  const om = await list(store, u, {}).catch(() => ({ docs: [] as any[] }))
  assert.ok(!om.docs.some((d: any) => d.type === 'approval_requested'))
})

test('REST: sign-in and same-origin required; request → approve → verify through the endpoints', async () => {
  const u = await mk('orderManager'); const admin = sa1
  const sign = async (usr: any, pw = GOOD) => ((await (await rest('/login', { email: usr.email, password: pw })).json()) as any).token as string
  const tu = await sign(u), ta = await sign(admin)
  const hdr = (t: string, origin = 'http://localhost:3000') => ({ Authorization: `JWT ${t}`, Origin: origin })
  assert.equal((await rest('/email-change/request', { newEmail: 'rest1@example.net', reason: 'new mailbox' })).status, 403, 'anonymous')
  assert.equal((await rest('/email-change/request', { newEmail: 'rest1@example.net', reason: 'new mailbox' }, hdr(tu, 'https://evil.example'))).status, 403, 'cross-origin')
  const rq: any = await (await rest('/email-change/request', { newEmail: 'rest1@example.net', reason: 'new mailbox' }, hdr(tu))).json()
  assert.equal(rq.ok, true)
  assert.equal((await rest(`/approvals/${rq.id}/approve`, {}, hdr(tu))).status, 403, 'requester cannot approve over REST')
  const bad = await rest(`/approvals/${rq.id}/approve`, {}, hdr(await sign(await mk('storeManager'))))
  assert.equal(bad.status >= 400, true)
  const ok: any = await (await rest(`/approvals/${rq.id}/approve`, {}, hdr(ta))).json()
  assert.equal(ok.ok, true)
  const lst: any = await (await rest('/approvals?tab=mine', undefined, hdr(tu), 'GET')).json()
  assert.equal(lst.docs.some((d: any) => String(d.id) === String(rq.id) && d.status === 'approved'), true)
  await settle()
  const token = tokenIn(lastTo('rest1@example.net'))
  assert.equal((await rest('/email-change/verify', { token })).status, 200)
  assert.equal((await rest('/email-change/verify', { token })).status, 400, 'replay')
  assert.equal((await row(u.id)).email, 'rest1@example.net')
})
