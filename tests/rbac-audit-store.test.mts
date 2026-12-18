// B04B: durable audit store, append-only enforcement, atomicity, scoped reads, export, alerts, private evidence files.
// Run: node --import tsx --test tests/rbac-audit-store.test.mts
import { signedIn } from './helpers/roleConfig.mts'
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { handleEndpoints } from 'payload'
import { startHarness } from './helpers/harness.mts'

const h = await startHarness()
const { p } = h
const A = await import('../src/lib/rbac/audit.ts')
const S = await import('../src/lib/rbac/staffService.ts')
const { installAuditStore, resetAlertMailThrottle } = await import('../src/lib/rbac/audit-store/install.ts')
const R = await import('../src/lib/rbac/audit-store/read.ts')
const X = await import('../src/lib/rbac/audit-store/export.ts')
const { auditDenied } = await import('../src/lib/rbac/audit-store/denied.ts')
const { flushBackground } = await import('../src/lib/rbac/tx.ts')
const files = await import('../src/lib/rbac/files.ts')
after(async () => { A.installAuditSink(null); await h.stop() })

const GOOD = 'Tq7#vLm9-Xe2!ok'
let n = 0
const SVC = { staffService: true, generatedSecret: true }
const mk = async (role: string) => signedIn({ ...(await p.create({ collection: 'users', context: SVC, data: { email: `store${++n}@example.org`, password: GOOD, role, name: `Person ${n}` } as any })), collection: 'users' }) as any
const rows = async (where: any = {}, limit = 200) => (await p.find({ collection: 'audit-log', where, limit, sort: 'at', depth: 0, overrideAccess: true, context: {} })).docs as any[]
const sql = (q: string) => ((p.db as any).pool ? (p.db as any).pool.query(q) : (p.db as any).client.execute(q))
const quiet = () => p.count({ collection: 'audit-log', overrideAccess: true })
const sa = await mk('superAdmin')
const om = await mk('orderManager'), fm = await mk('financeManager'), cm = await mk('contentManager'), sm = await mk('storeManager')
const status = await installAuditStore(p)

test('the store is installed at start-up: B03 staff actions are stored, with users mapped to staff, allowlisted, retention-labelled', async () => {
  assert.equal(status, 'installed')
  const r = await S.createStaff(p, sa, { email: 'newbie@example.org', name: 'Newbie', role: 'orderManager', mode: 'invite' }, { deliver: async () => true })
  const [row] = await rows({ and: [{ action: { equals: 'staff.create' } }, { resourceId: { equals: String(r.userId) } }] })
  assert.ok(row, 'audit row exists')
  assert.deepEqual([row.category, row.resourceType, row.retentionClass, row.actorId, row.actorRole, row.outcome], ['staff', 'staff', '7y', String(sa.id), 'superAdmin', 'success'])
  assert.deepEqual(row.after, { role: 'orderManager' })
  assert.ok(!JSON.stringify(row).includes('newbie@example.org'), 'no email address in the audit row')
})

test('append-only: update, delete, bulk and unscoped create are refused for every role, with or without access rules; the database refuses too', async () => {
  const [row] = await rows()
  await assert.rejects(p.update({ collection: 'audit-log', id: row.id, data: { outcome: 'failed' }, overrideAccess: true }), /cannot be changed/)
  await assert.rejects(p.update({ collection: 'audit-log', where: { id: { exists: true } }, data: { outcome: 'failed' }, overrideAccess: true }))
  await assert.rejects(p.delete({ collection: 'audit-log', id: row.id, overrideAccess: true }), /cannot be changed/)
  await assert.rejects(p.delete({ collection: 'audit-log', where: { id: { exists: true } }, overrideAccess: true }))
  await assert.rejects(p.create({ collection: 'audit-log', overrideAccess: true, data: { eventId: 'forged-0001', at: new Date().toISOString(), correlationId: 'forged-0001', category: 'staff', action: 'staff.create', outcome: 'success', severity: 'info', retentionClass: '7y', actorKind: 'staff' } as any }), /cannot be changed/)
  for (const u of [sa, om]) {
    await assert.rejects(p.update({ collection: 'audit-log', id: row.id, data: { outcome: 'failed' }, user: u, overrideAccess: false }))
    await assert.rejects(p.delete({ collection: 'audit-log', id: row.id, user: u, overrideAccess: false }))
    await assert.rejects(p.create({ collection: 'audit-log', user: u, overrideAccess: false, data: { eventId: 'forged-0002' } as any }))
  }
  // REST as a signed-in Super Admin: no way in either
  const login = await handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api/users/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: sa.email, password: GOOD }) }) })
  assert.equal(login.status, 200)
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0]
  const rest = (method: string, path: string, body?: any) => handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api/audit-log' + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }) })
  assert.ok([401, 403, 404].includes((await rest('PATCH', '/' + row.id, { outcome: 'failed' })).status))
  assert.ok([401, 403, 404].includes((await rest('DELETE', '/' + row.id)).status))
  assert.ok([401, 403, 404].includes((await rest('POST', '', { eventId: 'forged-0003' })).status))
  assert.equal((p.collections['audit-log'] as any).config.graphQL, false, 'no GraphQL surface at all')
  // database-level: raw UPDATE / DELETE are aborted by the triggers
  await assert.rejects(sql(`UPDATE audit_log SET outcome = 'failed'`), /append-only/)
  await assert.rejects(sql(`DELETE FROM audit_log`), /append-only/)
  assert.equal((await rows({ id: { equals: row.id } }))[0].outcome, 'success', 'row unchanged')
  assert.equal((await rows({ eventId: { like: 'forged' } })).length, 0, 'nothing forged')
})

test('atomic: if the audit write fails the staff change is rolled back (fault injection), and normal service resumes', async () => {
  const before = await quiet()
  await installAuditStore(p, { beforeWrite: () => { throw new Error('disk full') } })
  await assert.rejects(S.createStaff(p, sa, { email: 'ghost@example.org', name: 'Ghost', role: 'orderManager', mode: 'invite' }, { deliver: async () => true }))
  assert.equal((await p.count({ collection: 'users', overrideAccess: true, where: { email: { equals: 'ghost@example.org' } } })).totalDocs, 0, 'no staff account was kept')
  const victim = await mk('orderManager')
  await assert.rejects(S.setStaffStatus(p, sa, { userId: victim.id, status: 'inactive', reason: 'testing rollback' }))
  assert.equal(((await p.findByID({ collection: 'users', id: victim.id, overrideAccess: true, depth: 0 })) as any).status, 'active', 'status unchanged')
  assert.equal(await quiet().then((c) => c.totalDocs), before.totalDocs, 'no half-written audit rows')
  await installAuditStore(p)
  await S.setStaffStatus(p, sa, { userId: victim.id, status: 'inactive', reason: 'testing rollback' })
  assert.equal(((await p.findByID({ collection: 'users', id: victim.id, overrideAccess: true, depth: 0 })) as any).status, 'inactive')
  assert.ok((await rows({ and: [{ action: { equals: 'staff.deactivate' } }, { resourceId: { equals: String(victim.id) } }] })).length === 1)
})

const ev = (actor: any, input: any, ip?: string) => A.recordAudit(actor, { ...input, ...(ip ? { network: { ip, userAgent: 'UA' } } : {}) })
test('scoped reads: own area and own events only; detail and network limited; Super Admin sees all; shoppers and visitors nothing', async () => {
  await ev(om, { category: 'order', action: 'order.cancel', resource: { type: 'order', id: 1 }, reason: 'customer asked', after: { status: 'cancelled' } })
  await ev(fm, { category: 'payment', action: 'payment.manualConfirm', resource: { type: 'order', id: 2 }, reason: 'bank statement checked', after: { paymentStatus: 'paid', amountPaid: 500 } })
  await ev(sm, { category: 'inventory', action: 'inventory.adjust', resource: { type: 'product', id: 3 }, reason: 'recount', after: { delta: 2 } })
  await ev(sa, { category: 'security', action: 'security.emergency.login', resource: { type: 'staff', id: sa.id } }, '203.0.113.7')
  const seen = async (u: any) => (await R.readAudit(p, u, { limit: 100 })).docs
  const omDocs = await seen(om)
  assert.ok(omDocs.some((d) => d.action === 'order.cancel'))
  assert.ok(!omDocs.some((d) => ['staff', 'security', 'payment', 'export'].includes(d.category) && String(d.actor.id) !== String(om.id)), 'no staff/security/payment history for an Order Manager')
  assert.ok(omDocs.every((d) => !d.network), 'no IP / user agent below Super Admin')
  const fmDocs = await seen(fm)
  assert.ok(fmDocs.some((d) => d.action === 'payment.manualConfirm' && (d.after as any)?.amountPaid === 500), 'Finance sees payment detail')
  assert.ok(!fmDocs.some((d) => d.category === 'inventory'))
  const cmDocs = await seen(cm)
  assert.ok(!cmDocs.some((d) => d.category === 'payment' || d.category === 'order'))
  const saDocs = await seen(sa)
  assert.ok(saDocs.some((d) => d.action === 'staff.create') && saDocs.some((d) => d.network?.ip === '203.0.113.7'), 'Super Admin sees everything including network detail')
  for (const nobody of [null, { ...om, collection: 'customers' }, { ...om, status: 'inactive' }]) await assert.rejects(R.readAudit(p, nobody, {}), /permission/)
  // the collection's own access rules (admin UI / REST) give the same scope
  const viaAccess = (await p.find({ collection: 'audit-log', user: om, overrideAccess: false, limit: 200, depth: 0 })).docs as any[]
  assert.ok(viaAccess.length > 0 && viaAccess.every((d) => d.category !== 'staff' || String(d.actorId) === String(om.id)))
  assert.ok(viaAccess.every((d) => d.ip === undefined && d.userAgent === undefined), 'network fields hidden by field access')
  await assert.rejects(p.find({ collection: 'audit-log', user: { ...om, collection: 'customers' }, overrideAccess: false }))
})

test('reading restricted history is itself recorded; if that record cannot be written the read is refused', async () => {
  const count = async (who: any) => (await rows({ and: [{ action: { equals: 'security.access.restricted' } }, { actorId: { equals: String(who.id) } }] })).length
  const b1 = await count(sa); await R.readAudit(p, sa, {}); assert.equal(await count(sa), b1 + 1)
  const b2 = await count(fm); await R.readAudit(p, fm, {}); assert.equal(await count(fm), b2 + 1, 'Finance reading financial activity is recorded')
  const b3 = await count(cm); await R.readAudit(p, cm, {}); assert.equal(await count(cm), b3, 'ordinary scoped reads are not')
  const last = (await rows({ action: { equals: 'security.access.restricted' } })).at(-1)
  assert.deepEqual(last.after, { area: 'audit-log', recordType: 'financial-activity' })
  await installAuditStore(p, { beforeWrite: () => { throw new Error('down') } })
  await assert.rejects(R.readAudit(p, sa, {}))
  await installAuditStore(p)
})

test('Q1: a denied attempt with no valid reason is recorded under security.access.restricted with the fixed text', async () => {
  const before = (await rows({ action: { equals: 'security.access.restricted' } })).length
  assert.equal(await auditDenied(om, { category: 'order', action: 'order.cancel', resource: { type: 'order', id: 9 } }), true)
  const all = await rows({ action: { equals: 'security.access.restricted' } })
  assert.equal(all.length, before + 1)
  assert.deepEqual([all.at(-1).outcome, all.at(-1).reason, all.at(-1).after], ['denied', 'Denied attempt, reason not supplied', { area: 'order', recordType: 'order.cancel' }])
  assert.equal(await auditDenied(om, { category: 'order', action: 'order.cancel', resource: { type: 'order', id: 9 }, reason: 'not allowed to cancel' }), true)
  assert.equal((await rows({ and: [{ action: { equals: 'order.cancel' } }, { outcome: { equals: 'denied' } }] })).length, 1)
})

test('export: Super Admin only; reason AND confirmation; formula-safe; no network detail; audited before data is returned; fail closed; capped', async () => {
  await ev(sa, { category: 'staff', action: 'staff.deactivate', resource: { type: 'staff', id: 77 }, reason: '=HYPERLINK("http://evil.example","x")' })
  const base = { format: 'csv', reason: 'Quarterly review of staff changes', confirm: true }
  for (const who of [om, fm, sm, cm, null]) assert.equal((await X.exportAudit(p, who, base) as any).status, 403)
  assert.equal((await X.exportAudit(p, sa, { ...base, format: 'xml' }) as any).code, 'BAD_FORMAT')
  const noReason = await X.exportAudit(p, sa, { ...base, reason: 'x' }) as any
  assert.deepEqual([noReason.ok, noReason.code], [false, 'REASON_REQUIRED'])
  assert.equal((await X.exportAudit(p, sa, { ...base, confirm: 'yes' }) as any).code, 'CONFIRMATION_REQUIRED')
  assert.equal((await X.exportAudit(p, sa, { ...base, filters: { categories: ['nope'] } }) as any).code, 'BAD_FILTER')
  assert.ok((await rows({ and: [{ action: { equals: 'security.access.restricted' } }, { outcome: { equals: 'denied' } }, { reason: { equals: 'Denied attempt, reason not supplied' } }] })).length >= 2, 'refusals without a valid reason are recorded')

  const res: any = await X.exportAudit(p, sa, { ...base, filters: { categories: ['staff'] }, network: { ip: '198.51.100.4', userAgent: 'curl' } })
  assert.equal(res.ok, true); assert.match(res.contentType, /^text\/csv/); assert.match(res.filename, /^satsuki-audit-\d{8}-\d{4}\.csv$/)
  assert.ok(res.body.includes(`"'=HYPERLINK(`), 'formula neutralised'); assert.ok(!/"=HYPERLINK/.test(res.body))
  assert.ok(!res.body.includes('203.0.113.7') && !res.body.includes('198.51.100.4'), 'network detail is never exported')
  const logged = (await rows({ and: [{ action: { equals: 'audit.export' } }, { outcome: { equals: 'success' } }] })).at(-1)
  assert.deepEqual([logged.after.format, logged.after.recordCount, logged.after.categories, logged.reason], ['csv', res.count, ['staff'], base.reason])
  assert.ok(!JSON.stringify(logged).includes('HYPERLINK'), 'the audit entry holds metadata only')

  const js: any = await X.exportAudit(p, sa, { ...base, format: 'json' })
  assert.equal(JSON.parse(js.body).count, js.count)
  assert.equal((await X.exportAudit(p, sa, { ...base, maxRecords: 2 }) as any).code, 'EXPORT_TOO_LARGE')
  assert.equal((await rows({ and: [{ action: { equals: 'audit.export' } }, { outcome: { equals: 'failed' } }] })).length, 1, 'the refused export is recorded')
  // no audit record, no data
  await installAuditStore(p, { beforeWrite: () => { throw new Error('down') } })
  const stopped: any = await X.exportAudit(p, sa, base)
  assert.deepEqual([stopped.ok, stopped.code, 'body' in stopped], [false, 'AUDIT_WRITE_FAILED', false])
  await installAuditStore(p)
  // the HTTP endpoint: same rules, attachment headers, cross-site posts refused
  const login = await handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api/users/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: sa.email, password: GOOD }) }) })
  const cookie = (login.headers.get('set-cookie') ?? '').split(';')[0]
  const post = (headers: Record<string, string>, body: any) => handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api/audit-log/export', { method: 'POST', headers: { cookie, 'content-type': 'application/json', host: 'localhost:3000', ...headers }, body: JSON.stringify(body) }) })
  const ok = await post({}, base)
  assert.equal(ok.status, 200); assert.match(ok.headers.get('content-disposition') ?? '', /^attachment; filename=/); assert.equal(ok.headers.get('cache-control'), 'no-store')
  assert.equal((await post({ origin: 'https://evil.example' }, base)).status, 403)
  assert.equal((await post({}, { ...base, confirm: false })).status, 400)
})

test('security alerts: in-app list for Super Admins only; the alert email carries no detail and is not repeated', async () => {
  const mails: { to: string; subject: string; text: string }[] = []
  resetAlertMailThrottle()
  await installAuditStore(p, { deliver: async (to: string, subject: string, text: string) => { mails.push({ to, subject, text }); return true } })
  const res: any = await X.exportAudit(p, sa, { format: 'json', reason: 'Alert wiring check', confirm: true })
  assert.equal(res.ok, true)
  await flushBackground(); await new Promise((r) => setTimeout(r, 100))
  assert.ok(mails.length >= 1, 'Super Admins were emailed')
  assert.ok(mails.every((m) => m.subject === 'SATSUKI security notice' && !/@|\d|Alert wiring check|export of/i.test(m.text)), JSON.stringify(mails[0]))
  const n = mails.length
  await X.exportAudit(p, sa, { format: 'json', reason: 'Second one in a row', confirm: true })
  await flushBackground(); await new Promise((r) => setTimeout(r, 100))
  assert.equal(mails.length, n, 'throttled: one email per action per 10 minutes')
  const alerts = await R.securityAlerts(p, sa, {})
  assert.ok(alerts.docs.length > 0 && alerts.docs.every((d) => d.category === 'security' || ['warning', 'critical'].includes(d.severity)))
  for (const who of [om, fm, sm, cm]) await assert.rejects(R.securityAlerts(p, who, {}), /permission/)
  await installAuditStore(p)
})

test('private evidence: payment screenshots need payments.read; not readable by Order or Content managers; ordinary media stays separate', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
  const doc: any = await p.create({ collection: 'payment-proofs', overrideAccess: true, data: { orderNumber: 'T-B04B' }, file: { data: png, mimetype: 'image/png', name: 'b04b-test.png', size: png.length } })
  try {
    for (const who of [fm, sm, sa]) assert.equal((await p.find({ collection: 'payment-proofs', user: who, overrideAccess: false })).docs.length > 0, true, who.role)
    for (const who of [om, cm]) await assert.rejects(p.find({ collection: 'payment-proofs', user: who, overrideAccess: false }), undefined, who.role)
    await assert.rejects(p.find({ collection: 'payment-proofs', overrideAccess: false }), undefined, 'visitors')
    assert.equal(files.canOpenPrivateFile(fm, 'payment-proofs'), true)
    assert.equal(files.canOpenPrivateFile(om, 'payment-proofs'), false)
    assert.equal(files.isPrivateCollection('media'), false)
    // the route: mint a short-lived link, open it, audited; another person / tampering / expiry are refused
    const route = await import('../src/app/store/admin/private-file/route.ts')
    const login = async (u: any) => (await handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api/users/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: u.email, password: GOOD }) }) })).headers.get('set-cookie')!.split(';')[0]
    const [cFm, cOm] = [await login(fm), await login(om)]
    const mint = (cookie: string) => route.POST(new Request('http://localhost:3000/store/admin/private-file', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ collection: 'payment-proofs', id: doc.id }) }))
    assert.equal((await mint(cOm)).status, 403)
    const minted: any = await (await mint(cFm)).json()
    const open = (cookie: string, url: string) => route.GET(new Request('http://localhost:3000' + url, { headers: { cookie } }))
    const before = (await rows({ action: { equals: 'security.access.restricted' } })).length
    const got = await open(cFm, minted.url)
    assert.equal(got.status, 200); assert.equal(got.headers.get('content-type'), 'image/png'); assert.match(got.headers.get('cache-control') ?? '', /no-store/); assert.equal(got.headers.get('x-content-type-options'), 'nosniff')
    assert.deepEqual(Buffer.from(await got.arrayBuffer()), png)
    assert.equal((await rows({ action: { equals: 'security.access.restricted' } })).length, before + 1, 'the open was audited')
    assert.equal((await open(cOm, minted.url)).status, 403, 'a link is bound to the person it was issued to')
    assert.equal((await open(cFm, minted.url.replace(/sig=./, 'sig=A'))).status, 403, 'tampered')
    assert.equal((await route.GET(new Request('http://localhost:3000' + minted.url))).status, 403, 'not signed in')
    await installAuditStore(p, { beforeWrite: () => { throw new Error('down') } })
    assert.equal((await open(cFm, minted.url)).status, 503, 'no audit record, no file')
    await installAuditStore(p)
  } finally {
    try { await p.delete({ collection: 'payment-proofs', id: doc.id, overrideAccess: true }) } catch { /* */ }
    rmSync('payment-proofs/b04b-test.png', { force: true })
  }
})
