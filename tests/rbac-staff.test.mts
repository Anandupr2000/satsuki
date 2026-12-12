// // B03: staff lifecycle, passwords, sign-in limits, sessions, resets, emergency account.
// // Run: node --import tsx --test tests/rbac-staff.test.mts
// import { test, after } from 'node:test'
// import assert from 'node:assert/strict'
// import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
// import { tmpdir } from 'node:os'
// import path from 'node:path'
// import { handleEndpoints } from 'payload'
// import { startHarness } from './helpers/harness.mts'

// process.env.RESEND_API_KEY = 'local-fixture'
// const h = await startHarness()
// const { p } = h
// const S = await import('../src/lib/rbac/staffService.ts')
// const pol = await import('../src/lib/rbac/passwordPolicy.ts')
// const thr = await import('../src/lib/rbac/loginThrottle.ts')
// const ses = await import('../src/lib/rbac/sessions.ts')
// const tk = await import('../src/lib/rbac/staffTokens.ts')
// const { provisionEmergencySuperAdmin } = await import('../src/lib/rbac/emergency.ts')
// const { installAuditSink, MemoryAuditSink } = await import('../src/lib/rbac/audit.ts')
// const { isStaffUser } = await import('../src/lib/access.ts')

// const sink = new MemoryAuditSink()
// const mails: { to: string; subject: string; text: string }[] = []
// const deliver = async (to: string, subject: string, text: string) => { mails.push({ to, subject, text }); return true }
// const realFetch = globalThis.fetch
// globalThis.fetch = (async (url: any, opts: any) => { const b = JSON.parse(String(opts.body)); mails.push({ to: [].concat(b.to).join(','), subject: b.subject, text: b.text }); return Response.json({ id: 'x' }) }) as any
// const tmp = mkdtempSync(path.join(tmpdir(), 'satsuki-'))
// after(async () => { globalThis.fetch = realFetch; installAuditSink(null); rmSync(tmp, { recursive: true, force: true }); await h.stop() })
// await p.updateGlobal({ slug: 'email-settings', data: { provider: 'resend', senderEmail: 'store@example.org' } })

// const GOOD = 'Tq7#vLm9-Xe2!ok', GOOD2 = 'Rb4$nPw8-Yd6?zz'
// let n = 0
// const SVC = { staffService: true, generatedSecret: true }
// const mk = async (role: string, extra: Record<string, any> = {}) => {
//   const u: any = await p.create({ collection: 'users', context: SVC, data: { email: `person${++n}@example.org`, password: GOOD, role, ...extra } as any })
//   return { ...u, collection: 'users' }
// }
// const row = async (id: any) => (await p.findByID({ collection: 'users', id, depth: 0 })) as any
// const tokenIn = (m: { text: string }) => m.text.match(/token=([A-Za-z0-9_-]{43})/)![1]
// const rest = (route: string, body?: any, headers: Record<string, string> = {}, method = 'POST') =>
//   handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api/users' + route, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined }) })
// const login = (email: string, password: string, headers: Record<string, string> = {}) => rest('/login', { email, password }, headers)
// const { flushBackground } = await import('../src/lib/rbac/tx.ts')
// /** Waits for the alert emails that are sent after a request has finished. */
// const settle = async () => { await flushBackground(); await new Promise((r) => setTimeout(r, 50)) }
// const sa0 = await mk('superAdmin') // the Super Admin who performs staff actions
// installAuditSink(sink)

// // ---------------- password policy ----------------
// test('password policy: length, composition, common, patterns, own details; long passphrases allowed', async () => {
//   assert.equal((await pol.checkPassword(GOOD, { email: 'x@example.org' })).ok, true)
//   const bad = async (pw: any, ctx = {}) => (await pol.checkPassword(pw, ctx)) as any
//   assert.match((await bad('Short1!a')).problems.join(), /at least 12/)
//   assert.match((await bad('alllowercase1!x')).problems.join(), /uppercase/)
//   assert.match((await bad('ALLUPPERCASE1!X')).problems.join(), /lowercase/)
//   assert.match((await bad('NoNumbersHere!!')).problems.join(), /number/)
//   assert.match((await bad('NoSymbols12345Ab')).problems.join(), /symbol/)
//   assert.match((await bad('Password123!Abc')).problems.join(), /too common/)
//   assert.match((await bad('P@ssw0rd!!Satsuki')).problems.join(), /too common/)
//   assert.match((await bad('Aaaaaaaaaaaa1!')).problems.join(), /repeated|sequence|common/i)
//   assert.match((await bad('Zx9!abcdKm4$Wq')).problems.join(), /sequence/)
//   assert.match((await bad('Mary-Jones-77!Zq', { email: 'maryjones@example.org' })).problems.join(), /email name/)
//   assert.equal((await bad('x'.repeat(300))).ok, false)
//   assert.equal((await bad(undefined)).ok, false)
//   const passphrase = 'Horse-Staple-Battery-Correct-Orbit-Lantern-Quartz-9!-Velvet-Meadow-Ferry-Granite'
//   assert.ok(passphrase.length > 64); assert.equal((await pol.checkPassword(passphrase)).ok, true)
//   pol.setBreachChecker(async (pw) => pw === 'Zm3#rKp8-Qa1!bb'); assert.equal((await pol.checkPassword('Zm3#rKp8-Qa1!bb')).ok, false)
//   pol.setBreachChecker(async () => { throw new Error('offline') }); assert.equal((await pol.checkPassword('Zm3#rKp8-Qa1!bb')).ok, true, 'an outage never locks staff out')
//   pol.setBreachChecker(null)
// })

// test('the policy is enforced when staff change their own password; fixtures from trusted code are exempt', async () => {
//   const u = await mk('orderManager')
//   await assert.rejects(p.update({ collection: 'users', id: u.id, data: { password: 'weakpass' } as any, user: u, overrideAccess: false }), /at least 12/)
//   await p.update({ collection: 'users', id: u.id, data: { password: GOOD2 } as any, user: u, overrideAccess: false })
//   assert.ok((await p.login({ collection: 'users', data: { email: u.email, password: GOOD2 } })).token)
// })

// // ---------------- creation and onboarding ----------------
// test('creating staff needs the right permission, a valid role and, for Super Admin, explicit confirmation', async () => {
//   const sm = await mk('storeManager')
//   const base = { email: 'new1@example.org', name: 'New One', mode: 'invite' as const }
//   await assert.rejects(S.createStaff(p, sm, { ...base, role: 'contentManager' }, { deliver }), (e: any) => e.status === 403)
//   await assert.rejects(S.createStaff(p, sa0, { ...base, role: 'owner' as any }, { deliver }), (e: any) => e.code === 'BAD_ROLE')
//   await assert.rejects(S.createStaff(p, sa0, { ...base, role: 'superAdmin' }, { deliver }), (e: any) => e.code === 'CONFIRM_REQUIRED')
//   await assert.rejects(S.createStaff(p, sa0, { ...base, email: 'bad', role: 'contentManager' }, { deliver }), (e: any) => e.code === 'BAD_EMAIL')
//   assert.equal((await p.count({ collection: 'users', where: { email: { equals: 'new1@example.org' } } })).totalDocs, 0)
// })

// test('with no audit store the change is refused and rolled back (the gate until B04)', async () => {
//   installAuditSink(null)
//   await assert.rejects(S.createStaff(p, sa0, { email: 'gated@example.org', name: 'Gated', role: 'contentManager', mode: 'invite' }, { deliver }), (e: any) => e.code === 'AUDIT_UNAVAILABLE')
//   assert.equal((await p.count({ collection: 'users', where: { email: { equals: 'gated@example.org' } } })).totalDocs, 0, 'nothing left behind')
//   const target = await mk('orderManager')
//   await assert.rejects(S.setStaffStatus(p, sa0, { userId: target.id, status: 'inactive', reason: 'Left the company' }), (e: any) => e.code === 'AUDIT_UNAVAILABLE')
//   await assert.rejects(S.assignStaffRole(p, sa0, { userId: target.id, role: 'contentManager', reason: 'Moved teams' }), (e: any) => e.code === 'AUDIT_UNAVAILABLE')
//   const r = await row(target.id); assert.deepEqual([r.status, r.role, r.permissionVersion], ['active', 'orderManager', 0])
//   installAuditSink(sink)
// })

// test('invitation: created inactive and pending, one 24h single-use link, no access until accepted', async () => {
//   mails.length = 0
//   const res = await S.createStaff(p, sa0, { email: 'invitee@example.org', name: 'Invitee', role: 'contentManager', mode: 'invite' }, { deliver })
//   assert.equal(res.emailed, true); assert.equal((res as any).temporaryPassword, undefined)
//   const u = await row(res.userId)
//   assert.deepEqual([u.status, u.onboardingState, u.role, u.mustChangePassword], ['inactive', 'pending', 'contentManager', false])
//   assert.equal(isStaffUser({ ...u, collection: 'users' }), false)
//   const token = tokenIn(mails[0])
//   assert.equal(mails[0].text.includes('/staff/accept?token='), true)
//   await assert.rejects(p.login({ collection: 'users', data: { email: u.email, password: 'anything-at-all-1A!' } }), 'no usable password before acceptance')
//   // weak password: refused, link kept
//   assert.deepEqual(await S.acceptInvitation(p, { token, password: 'weak' }), { ok: false, reason: 'weak', problems: (await pol.checkPassword('weak', { email: u.email }) as any).problems })
//   assert.ok(await tk.checkStaffToken(p, 'staff_invite', token))
//   const ok = await S.acceptInvitation(p, { token, password: GOOD, name: 'Invitee Name' })
//   assert.equal(ok.ok, true)
//   const a = await row(res.userId)
//   assert.deepEqual([a.status, a.onboardingState, a.name], ['active', 'complete', 'Invitee Name'])
//   assert.equal(isStaffUser({ ...a, collection: 'users' }), true)
//   assert.deepEqual(await S.acceptInvitation(p, { token, password: GOOD2 }), { ok: false, reason: 'invalid' }, 'replay refused')
//   assert.equal((await login(u.email, GOOD)).status, 200)
// })

// test('invitation: expired, replaced and made-up links are refused; resend cancels the old link; reset links are not invitations', async () => {
//   mails.length = 0
//   const res = await S.createStaff(p, sa0, { email: 'invitee2@example.org', name: 'Two', role: 'orderManager', mode: 'invite' }, { deliver })
//   const first = tokenIn(mails[0])
//   await S.reissueOnboarding(p, sa0, res.userId, { deliver })
//   const second = tokenIn(mails[1])
//   assert.notEqual(first, second)
//   assert.deepEqual(await S.acceptInvitation(p, { token: first, password: GOOD }), { ok: false, reason: 'invalid' })
//   for (const bad of ['', 'a'.repeat(43), 'nope', second.slice(1) + 'x']) assert.equal((await S.acceptInvitation(p, { token: bad, password: GOOD })).ok, false)
//   // a reset-purpose code never works as an invitation
//   const reset = await tk.issueStaffToken(p, { purpose: 'staff_reset', userId: res.userId })
//   assert.equal((await S.acceptInvitation(p, { token: reset.token, password: GOOD })).ok, false)
//   // expiry
//   await p.update({ collection: 'staff-tokens', where: { and: [{ user: { equals: res.userId } }, { purpose: { equals: 'staff_invite' } }, { revokedAt: { exists: false } }] } as any, data: { expiresAt: new Date(Date.now() - 1000).toISOString() } as any })
//   assert.deepEqual(await S.acceptInvitation(p, { token: second, password: GOOD }), { ok: false, reason: 'invalid' })
//   // simultaneous use succeeds once
//   const re = await S.reissueOnboarding(p, sa0, res.userId, { deliver }); void re
//   const t3 = tokenIn(mails[mails.length - 1])
//   const rs = await Promise.all([1, 2, 3, 4].map(() => S.acceptInvitation(p, { token: t3, password: GOOD })))
//   assert.equal(rs.filter((r) => r.ok).length, 1)
// })

// test('temporary password: works once to reach the change screen, gives no access, must be replaced, expires after 24h', async () => {
//   const res: any = await S.createStaff(p, sa0, { email: 'temp1@example.org', name: 'Temp', role: 'financeManager', mode: 'temporary' }, { deliver })
//   const temp = res.temporaryPassword as string
//   assert.ok(temp && (await pol.checkPassword(temp)).ok, 'the generated password meets the policy')
//   const u = await row(res.userId)
//   assert.equal(JSON.stringify(u).includes(temp), false, 'never stored in the clear')
//   const li = await login(u.email, temp); assert.equal(li.status, 200)
//   const signedIn = ((await li.json()) as any).user
//   assert.equal(isStaffUser({ ...signedIn, collection: 'users' }), false, 'no access before the change')
//   assert.deepEqual(await S.completeTemporaryPassword(p, { ...signedIn, collection: 'users' }, temp), { ok: false, reason: 'weak', problems: ['Choose a different password from the temporary one.'] })
//   assert.equal(((await S.completeTemporaryPassword(p, { ...signedIn, collection: 'users' }, 'weak')) as any).reason, 'weak')
//   const done = await rest('/change-temporary-password', { email: u.email, temporaryPassword: temp, password: GOOD2 })
//   assert.equal(done.status, 200)
//   const a = await row(res.userId)
//   assert.deepEqual([a.status, a.onboardingState, a.mustChangePassword], ['active', 'complete', false])
//   assert.equal((await login(u.email, temp)).status === 200, false, 'the temporary password stops working')
//   assert.equal((await login(u.email, GOOD2)).status, 200)
//   // expiry
//   const r2: any = await S.createStaff(p, sa0, { email: 'temp2@example.org', name: 'Temp2', role: 'orderManager', mode: 'temporary' }, { deliver })
//   await p.update({ collection: 'users', id: r2.userId, context: SVC, data: { tempPasswordExpiresAt: new Date(Date.now() - 1000).toISOString() } as any })
//   assert.equal((await login('temp2@example.org', r2.temporaryPassword)).status === 200, false, 'an expired temporary password cannot sign in')
//   // replacing it gives a new one and kills the old one
//   const r3: any = await S.reissueOnboarding(p, sa0, r2.userId, { deliver })
//   assert.notEqual(r3.temporaryPassword, r2.temporaryPassword)
//   assert.equal((await login('temp2@example.org', r2.temporaryPassword)).status === 200, false)
//   assert.equal((await login('temp2@example.org', r3.temporaryPassword)).status, 200)
// })

// // ---------------- activation, roles, last Super Admin ----------------
// test('deactivation: reason required, revokes sessions at once, blocks sign-in, never deletes, is audited; reactivation needs a fresh sign-in', async () => {
//   const t = await mk('orderManager')
//   const li: any = await (await login(t.email, GOOD)).json()
//   assert.ok((await p.auth({ headers: new Headers({ Authorization: `JWT ${li.token}` }) })).user, 'session works')
//   await assert.rejects(S.setStaffStatus(p, sa0, { userId: t.id, status: 'inactive', reason: '  ' }), (e: any) => e.code === 'REASON_REQUIRED')
//   const before = sink.list().length
//   await S.setStaffStatus(p, sa0, { userId: t.id, status: 'inactive', reason: 'Left the company' })
//   assert.equal((await row(t.id)).status, 'inactive')
//   assert.equal((await p.auth({ headers: new Headers({ Authorization: `JWT ${li.token}` }) })).user, null, 'existing token is dead at once')
//   assert.equal((await login(t.email, GOOD)).status === 200, false, 'cannot sign in while inactive')
//   const ev = sink.list().slice(before).find((e) => e.action === 'staff.deactivate')!
//   assert.deepEqual([ev.reason, ev.actor.role, ev.after], ['Left the company', 'superAdmin', { status: 'inactive' }])
//   await S.setStaffStatus(p, sa0, { userId: t.id, status: 'active', reason: 'Returned' })
//   assert.equal((await p.auth({ headers: new Headers({ Authorization: `JWT ${li.token}` }) })).user, null, 'old token does not come back')
//   assert.equal((await login(t.email, GOOD)).status, 200)
//   assert.ok(await row(t.id), 'record kept')
//   // someone without the permission, and onboarding-pending accounts
//   await assert.rejects(S.setStaffStatus(p, await mk('storeManager'), { userId: t.id, status: 'inactive', reason: 'x'.repeat(8) }), (e: any) => e.status === 403)
//   mails.length = 0
//   const inv = await S.createStaff(p, sa0, { email: 'pend@example.org', name: 'Pend', role: 'contentManager', mode: 'invite' }, { deliver })
//   await assert.rejects(S.setStaffStatus(p, sa0, { userId: inv.userId, status: 'active', reason: 'Activate early' }), (e: any) => e.code === 'ONBOARDING_PENDING')
// })

// test('nobody changes their own status or role; the emergency account is protected', async () => {
//   const sa = await mk('superAdmin')
//   await assert.rejects(S.setStaffStatus(p, sa, { userId: sa.id, status: 'inactive', reason: 'Testing it' }), (e: any) => e.code === 'SELF')
//   await assert.rejects(S.assignStaffRole(p, sa, { userId: sa.id, role: 'contentManager', reason: 'Testing it' }), (e: any) => e.code === 'SELF')
//   const em = await p.create({ collection: 'users', context: { ...SVC, trustedProvisioning: true }, data: { email: 'em-protect@example.org', password: GOOD, role: 'superAdmin', isEmergency: true } as any })
//   await assert.rejects(S.setStaffStatus(p, sa, { userId: em.id, status: 'inactive', reason: 'Testing it' }), (e: any) => e.code === 'PROTECTED')
//   await assert.rejects(S.assignStaffRole(p, sa, { userId: em.id, role: 'contentManager', reason: 'Testing it' }), (e: any) => e.code === 'PROTECTED')
//   // Housekeeping for the later provisioning test: lift the designation directly in the database (the API cannot).
//   await (p.db as any).updateOne({ collection: 'users', id: em.id, data: { isEmergency: false }, req: {} })
// })

// test('role changes: reason, confirmation for Super Admin, history, permission version, sessions revoked', async () => {
//   const t = await mk('contentManager')
//   const li: any = await (await login(t.email, GOOD)).json()
//   await assert.rejects(S.assignStaffRole(p, sa0, { userId: t.id, role: 'storeManager', reason: '' }), (e: any) => e.code === 'REASON_REQUIRED')
//   await assert.rejects(S.assignStaffRole(p, sa0, { userId: t.id, role: 'superAdmin', reason: 'Needs full access' }), (e: any) => e.code === 'CONFIRM_REQUIRED')
//   await assert.rejects(S.assignStaffRole(p, await mk('financeManager'), { userId: t.id, role: 'storeManager', reason: 'Not allowed' }), (e: any) => e.status === 403)
//   await S.assignStaffRole(p, sa0, { userId: t.id, role: 'storeManager', reason: 'Promoted to store manager' })
//   const r = await row(t.id)
//   assert.deepEqual([r.role, r.permissionVersion], ['storeManager', 1])
//   assert.deepEqual(r.roleHistory.map((x: any) => x.role), ['superAdmin' === r.role ? '' : (r.roleHistory[0]?.role ?? 'storeManager'), 'storeManager'].slice(-r.roleHistory.length))
//   assert.equal(r.roleHistory.at(-1).reason, 'Promoted to store manager')
//   assert.equal((await p.auth({ headers: new Headers({ Authorization: `JWT ${li.token}` }) })).user, null, 'sessions revoked so new permissions apply')
//   const ev = sink.list().filter((e) => e.action === 'staff.role.assign').at(-1)!
//   assert.deepEqual([ev.before, ev.after], [{ role: 'contentManager' }, { role: 'storeManager' }])
//   await S.assignStaffRole(p, sa0, { userId: t.id, role: 'superAdmin', reason: 'Appointed as second owner', confirmSuperAdmin: true })
//   assert.equal((await row(t.id)).role, 'superAdmin')
//   assert.ok(sink.list().some((e) => e.action === 'staff.superAdmin.appoint'))
// })

// test('the last active Super Admin cannot be demoted or deactivated, even by two people at once', async () => {
//   // An isolated population: deactivate every other Super Admin first by hand (trusted fixture), leaving exactly two.
//   const all = (await p.find({ collection: 'users', where: { role: { in: ['superAdmin', 'admin'] } } as any, limit: 500, depth: 0 })).docs as any[]
//   for (const u of all) await p.update({ collection: 'users', id: u.id, context: SVC, data: { status: 'inactive' } as any })
//   const a = await mk('superAdmin'); const b = await mk('superAdmin'); const boss = await mk('superAdmin')
//   await p.update({ collection: 'users', id: boss.id, context: SVC, data: { status: 'inactive' } as any }) // acts as an actor but is not counted
//   // Two simultaneous demotions of each other: exactly one may succeed.
//   const results = await Promise.allSettled([
//     S.assignStaffRole(p, b, { userId: a.id, role: 'contentManager', reason: 'Concurrent demotion A' }),
//     S.assignStaffRole(p, a, { userId: b.id, role: 'contentManager', reason: 'Concurrent demotion B' }),
//   ])
//   assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
//   const reject: any = (results.find((r) => r.status === 'rejected') as any).reason
//   assert.equal(reject.code, 'LAST_SUPER_ADMIN')
//   const remaining = (await p.count({ collection: 'users', where: { and: [{ role: { equals: 'superAdmin' } }, { status: { not_equals: 'inactive' } }] } as any })).totalDocs
//   assert.equal(remaining, 1)
//   const survivor = (await row(a.id)).role === 'superAdmin' ? a : b
//   const other = survivor === a ? b : a
//   await assert.rejects(S.setStaffStatus(p, other, { userId: survivor.id, status: 'inactive', reason: 'Remove last admin' }), (e: any) => e.status === 403 || e.code === 'LAST_SUPER_ADMIN')
// })

// // ---------------- password reset ----------------
// test('self-service reset: generic answer, only active onboarded accounts get a 30 minute single-use link, sessions revoked, inactive never reactivated', async () => {
//   const active = await mk('orderManager'); const inactive = await mk('orderManager', { status: 'inactive' })
//   mails.length = 0
//   for (const email of [active.email, inactive.email, 'nobody@example.org', 'not an email']) assert.deepEqual(await S.requestPasswordReset(p, { email, ip: '9.9.9.9' }, { deliver }), { ok: true })
//   assert.equal(mails.length, 1); assert.equal(mails[0].to, active.email)
//   assert.match(mails[0].text, /\/staff\/reset\?token=/)
//   const token = tokenIn(mails[0])
//   const li: any = await (await login(active.email, GOOD)).json()
//   assert.deepEqual(await S.completePasswordReset(p, { token, password: 'weak' }), { ok: false, reason: 'weak', problems: (await pol.checkPassword('weak', { email: active.email }) as any).problems })
//   assert.equal((await S.completePasswordReset(p, { token, password: GOOD2 })).ok, true)
//   assert.deepEqual(await S.completePasswordReset(p, { token, password: GOOD }), { ok: false, reason: 'invalid' }, 'single use')
//   assert.equal((await p.auth({ headers: new Headers({ Authorization: `JWT ${li.token}` }) })).user, null, 'old sessions revoked')
//   assert.equal((await login(active.email, GOOD2)).status, 200)
//   // an inactive account: even a valid code created earlier never reactivates it
//   const t = await tk.issueStaffToken(p, { purpose: 'staff_reset', userId: inactive.id })
//   assert.deepEqual(await S.completePasswordReset(p, { token: t.token, password: GOOD2 }), { ok: false, reason: 'invalid' })
//   assert.equal((await row(inactive.id)).status, 'inactive')
//   // an invitation code is not a reset code
//   assert.equal(await tk.checkStaffToken(p, 'staff_reset', (await tk.issueStaffToken(p, { purpose: 'staff_invite', userId: active.id })).token), null)
// })

// test('reset links last 30 minutes; requests are rate limited; the built-in Payload reset endpoint is replaced', async () => {
//   const u = await mk('orderManager')
//   mails.length = 0
//   await S.requestPasswordReset(p, { email: u.email, ip: '8.8.8.8' }, { deliver })
//   const t = tokenIn(mails[0])
//   assert.equal(await tk.checkStaffToken(p, 'staff_reset', t, Date.now() + 29 * 60_000) != null, true)
//   assert.equal(await tk.checkStaffToken(p, 'staff_reset', t, Date.now() + 31 * 60_000), null)
//   assert.equal(tk.STAFF_TOKEN_TTL_MS.staff_invite, 24 * 3600_000)
//   const v = await mk('contentManager'); mails.length = 0
//   for (let i = 0; i < 8; i++) await S.requestPasswordReset(p, { email: v.email, ip: '7.7.7.7' }, { deliver })
//   assert.equal(mails.length, 5, 'at most 5 reset emails per hour per account')
//   // REST: forgot-password is ours (generic, staff-tokens row created, no Payload token)
//   const before = (await p.count({ collection: 'staff-tokens' })).totalDocs
//   const w = await mk('orderManager')
//   const res = await rest('/forgot-password', { email: w.email }); assert.equal(res.status, 200)
//   assert.equal((await p.count({ collection: 'staff-tokens' })).totalDocs, before + 1)
//   assert.equal(((await row(w.id)).resetPasswordToken ?? null), null, "Payload's own reset token is not used")
//   assert.equal((await rest('/refresh-token')).status, 403)
// })

// test('a Super Admin can send a reset link (reason required, audited, never sets a password)', async () => {
//   const t = await mk('orderManager'); mails.length = 0
//   await assert.rejects(S.adminTriggerReset(p, sa0, t.id, '', { deliver }), (e: any) => e.code === 'REASON_REQUIRED')
//   await assert.rejects(S.adminTriggerReset(p, await mk('storeManager'), t.id, 'Forgot it', { deliver }), (e: any) => e.status === 403)
//   await assert.rejects(S.adminTriggerReset(p, sa0, sa0.id, 'Forgot it', { deliver }), (e: any) => e.code === 'SELF')
//   assert.deepEqual(await S.adminTriggerReset(p, sa0, t.id, 'Locked out of their phone', { deliver }), { ok: true, emailed: true })
//   assert.equal((await login(t.email, GOOD)).status, 200, 'their password is unchanged until they use the link')
//   assert.ok(sink.list().some((e) => e.action === 'staff.resetPassword.admin' && e.reason === 'Locked out of their phone'))
// })

// // ---------------- sign-in limits ----------------
// test('progressive cooldown: 5, 10, 15 failures give 5, 15, 60 minutes; the correct password does not help during a cooldown', async () => {
//   assert.deepEqual([4, 5, 9, 10, 14, 15, 20].map(thr.ACCOUNT_COOLDOWN_MIN), [0, 5, 0, 15, 0, 60, 60])
//   const u = await mk('orderManager'); const hd = { 'x-forwarded-for': '10.0.0.' + (++n % 200) }
//   process.env.TRUST_PROXY = 'true'
//   for (let i = 0; i < 5; i++) assert.equal((await login(u.email, 'Wrong-Passw0rd-' + i + '!', hd)).status, 401)
//   const blocked = await login(u.email, GOOD, hd)
//   assert.equal(blocked.status, 429, 'blocked even with the right password')
//   assert.doesNotMatch(JSON.stringify(await blocked.json()), /locked|exists|account/i)
//   const key = (await p.find({ collection: 'auth-throttle', where: { kind: { equals: 'account' } } as any, depth: 0, limit: 100, sort: '-lastAttemptAt' })).docs.find((d: any) => d.count === 5) as any
//   assert.ok(key.cooldownUntil)
//   const minutes = Math.round((new Date(key.cooldownUntil).getTime() - new Date(key.lastAttemptAt).getTime()) / 60_000)
//   assert.equal(minutes, 5)
//   // cooldown ends -> sign-in works and clears the counter
//   await p.update({ collection: 'auth-throttle', id: key.id, data: { cooldownUntil: new Date(Date.now() - 1000).toISOString() } as any })
//   assert.equal((await login(u.email, GOOD, hd)).status, 200)
//   assert.equal(((await p.findByID({ collection: 'auth-throttle', id: key.id, depth: 0 })) as any).count, 0)
//   delete process.env.TRUST_PROXY
// })

// test('the same limits apply to emails that do not exist, so nothing reveals which accounts exist', async () => {
//   const statuses: number[] = []
//   for (let i = 0; i < 7; i++) statuses.push((await login('ghost@example.org', 'Wrong-Passw0rd-x' + i + '!')).status)
//   assert.deepEqual(statuses.slice(0, 5), [401, 401, 401, 401, 401]); assert.equal(statuses[5], 429)
// })

// test('network limit: more than 30 attempts in 15 minutes from one address pauses that address', async () => {
//   process.env.TRUST_PROXY = 'true'
//   const hd = { 'x-forwarded-for': '203.0.113.77' }; let last = 0
//   for (let i = 0; i < 32; i++) last = (await login(`probe${i}@example.org`, 'Wrong-Passw0rd-1!', hd)).status
//   assert.equal(last, 429)
//   delete process.env.TRUST_PROXY
//   assert.equal(thr.clientIp(new Headers({ 'x-forwarded-for': '1.2.3.4' })), 'unknown', 'forwarding headers ignored unless TRUST_PROXY=true')
// })

// // ---------------- sessions ----------------
// test('session: absolute 12h and idle 60min with a 5 minute warning; background checks do not extend it', async () => {
//   const t0 = new Date('2026-12-09T10:00:00Z').getTime()
//   const rec = { createdAt: new Date(t0).toISOString(), lastActivityAt: new Date(t0).toISOString() }
//   assert.equal(ses.sessionState(rec, t0 + 54 * 60_000).warn, false)
//   assert.equal(ses.sessionState(rec, t0 + 56 * 60_000).warn, true)
//   assert.equal(ses.sessionState(rec, t0 + 60 * 60_000).status, 'idle')
//   const busy = { ...rec, lastActivityAt: new Date(t0 + 11 * 3600_000 + 30 * 60_000).toISOString() }
//   assert.equal(ses.sessionState(busy, t0 + 11 * 3600_000 + 56 * 60_000).warn, true, 'warns before the 12h limit')
//   assert.equal(ses.sessionState(busy, t0 + 12 * 3600_000).status, 'expired')
//   assert.equal(ses.sessionState({ ...rec, revokedAt: 'x' }, t0).status, 'revoked')

//   const u = await mk('orderManager')
//   const li: any = await (await login(u.email, GOOD)).json()
//   const auth = (extra: Record<string, string> = {}) => p.auth({ headers: new Headers({ Authorization: `JWT ${li.token}`, ...extra }) })
//   assert.ok((await auth()).user, 'valid session')
//   const sid = ses.sidFromToken(li.token)!
//   const recDb = async () => (await p.find({ collection: 'staff-sessions', where: { sid: { equals: sid } } as any, depth: 0 })).docs[0] as any
//   assert.ok(await recDb())
//   // idle for 50 minutes: still valid; a background check does not move the clock, a normal request does
//   const set = (min: number) => p.update({ collection: 'staff-sessions', id: recDb().then?.name ? 0 : 0 } as any).catch(() => 0)
//   void set
//   const r1 = await recDb()
//   await p.update({ collection: 'staff-sessions', id: r1.id, data: { lastActivityAt: new Date(Date.now() - 50 * 60_000).toISOString() } as any })
//   assert.ok((await auth({ 'x-satsuki-background': '1' })).user)
//   const afterBg = new Date((await recDb()).lastActivityAt).getTime()
//   assert.ok(Date.now() - afterBg > 49 * 60_000, 'background polling did not extend the idle clock')
//   assert.ok((await auth()).user)
//   assert.ok(Date.now() - new Date((await recDb()).lastActivityAt).getTime() < 5_000, 'a normal request did')
//   // idle past 60 minutes: rejected, and the token cannot be used again
//   await p.update({ collection: 'staff-sessions', id: r1.id, data: { lastActivityAt: new Date(Date.now() - 61 * 60_000).toISOString() } as any })
//   assert.equal((await auth()).user, null)
//   assert.equal((await auth()).user, null, 'stays dead')
//   assert.equal(((await recDb()).revokedAt ?? null) !== null, true)
//   // logout ends the session
//   const li2: any = await (await login(u.email, GOOD)).json()
//   assert.ok((await p.auth({ headers: new Headers({ Authorization: `JWT ${li2.token}` }) })).user)
//   await ses.revokeStaffSessions(p, u.id)
//   assert.equal((await p.auth({ headers: new Headers({ Authorization: `JWT ${li2.token}` }) })).user, null)
// })

// test('session endpoints: status never extends, touch does, refresh is refused, shoppers and visitors get nothing', async () => {
//   const u = await mk('orderManager')
//   const li: any = await (await login(u.email, GOOD)).json()
//   const h2 = { Authorization: `JWT ${li.token}`, 'x-satsuki-background': '1' }
//   const st: any = await (await rest('/session-status', undefined, h2, 'GET')).json()
//   assert.equal(st.status, 'ok'); assert.ok(st.secondsLeft > 3500 && st.secondsLeft <= 3600)
//   assert.equal((await rest('/session-status', undefined, {}, 'GET')).status, 401)
//   assert.equal(((await (await rest('/session-touch', undefined, { Authorization: `JWT ${li.token}` })).json()) as any).ok, true)
//   assert.equal((await rest('/refresh-token', undefined, { Authorization: `JWT ${li.token}` })).status, 403)
//   const shopper: any = await p.create({ collection: 'customers', data: { email: 'shop-ses@example.org', password: GOOD, emailVerified: true } })
//   const sl: any = await (await handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api/customers/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: shopper.email, password: GOOD }) }) })).json()
//   assert.ok(sl.token, 'shopper sign-in unaffected')
//   assert.equal((await rest('/session-status', undefined, { Authorization: `JWT ${sl.token}` }, 'GET')).status, 401)
// })

// // ---------------- emergency account ----------------
// test('emergency Super Admin: created once, 0600 credential file outside the project, never reset, forced change, alerts others', async () => {
//   const file = path.join(tmp, 'emergency.txt')
//   assert.deepEqual(await provisionEmergencySuperAdmin(p, { email: 'emergency-real@example.org', credentialFile: path.join(process.cwd(), 'inside.txt') }), { status: 'refused', reason: 'The credential file must be outside the project folder.' })
//   assert.equal((await provisionEmergencySuperAdmin(p, { email: 'bad', credentialFile: file })).status, 'refused')
//   const clashing = await mk('orderManager')
//   assert.equal((await provisionEmergencySuperAdmin(p, { email: clashing.email, credentialFile: file })).status, 'refused')
//   assert.equal(existsSync(file), false, 'nothing written on refusal')

//   const res: any = await provisionEmergencySuperAdmin(p, { email: 'emergency-real@example.org', credentialFile: file })
//   assert.equal(res.status, 'created')
//   assert.equal(statSync(file).mode & 0o777, 0o600)
//   const text = readFileSync(file, 'utf8'); const pw = text.match(/temporary password: (\S+)/)![1]
//   const u = (await p.find({ collection: 'users', where: { email: { equals: 'emergency-real@example.org' } } as any, depth: 0 })).docs[0] as any
//   assert.deepEqual([u.isEmergency, u.role, u.status, u.mustChangePassword], [true, 'superAdmin', 'active', true])
//   assert.equal(JSON.stringify(u).includes(pw), false)
//   assert.equal(isStaffUser({ ...u, collection: 'users' }), false, 'no authority until the first-use change')
//   // idempotent: a second run changes nothing and never resets the credential or the file
//   assert.deepEqual(await provisionEmergencySuperAdmin(p, { email: 'emergency-real@example.org', credentialFile: path.join(tmp, 'again.txt') }), { status: 'exists' })
//   assert.equal(existsSync(path.join(tmp, 'again.txt')), false)
//   assert.equal(readFileSync(file, 'utf8'), text)
//   // sign-in alerts the other Super Admins (no secrets in the message), then the credential must be replaced
//   mails.length = 0
//   assert.equal((await login(u.email, pw)).status, 200)
//   await settle()
//   assert.ok(mails.some((m) => /emergency Super Administrator sign-in/.test(m.subject)), 'alert sent')
//   assert.ok(mails.every((m) => !m.text.includes(pw) && !m.text.includes(u.email)))
//   assert.ok(!mails.some((m) => m.to.includes('emergency-real@example.org')), 'not sent to the account itself')
//   const changed = await rest('/change-temporary-password', { email: u.email, temporaryPassword: pw, password: GOOD2 })
//   assert.equal(changed.status, 200)
//   const after = await row(u.id)
//   assert.deepEqual([after.mustChangePassword, after.isEmergency, after.status], [false, true, 'active'])
//   assert.equal(isStaffUser({ ...after, collection: 'users' }), true)
// })

// test('normal staff sign-ins do not trigger the emergency alert; sign-in is audited without secrets', async () => {
//   await settle() // let the previous test's own (legitimate) emergency alerts finish first
//   const u = await mk('orderManager'); mails.length = 0; const n0 = sink.list().length
//   assert.equal((await login(u.email, GOOD)).status, 200)
//   await settle()
//   assert.equal(mails.filter((m) => /emergency/.test(m.subject)).length, 0)
//   const ev = sink.list().slice(n0).find((e) => e.action === 'staff.login')!
//   assert.ok(ev); assert.equal(JSON.stringify(ev).includes(GOOD), false)
// })

// test('the pages and form exist and the staff routes are private (no indexing)', async () => {
//   for (const dir of ['accept', 'reset', 'forgot', 'temporary']) {
//     const src = readFileSync(`src/app/(frontend)/staff/${dir}/page.tsx`, 'utf8')
//     assert.match(src, /robots: \{ index: false/); assert.match(src, /referrer: 'no-referrer'/)
//   }
// })
