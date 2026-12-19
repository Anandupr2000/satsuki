// OBS-01: durable, redacted, non-blocking error capture and delivery to Google Sheets (fake Sheets/Google server).
// Run: node --import tsx --test --test-force-exit tests/obs.test.mts
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer, type Server } from 'node:http'
import { createPublicKey, createVerify, generateKeyPairSync } from 'node:crypto'
import { handleEndpoints } from 'payload'

// ---------------- fake Google (token + Sheets) ----------------
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })
const SID = 'S'.repeat(12) + 'heetId0123456789abcdef'
const tabs = new Map<string, string[][]>()
const calls: { method: string; path: string; valueInputOption?: string | null }[] = []
const fault = { status: 0, times: 0, dropAfterAppend: 0, tokenStatus: 0 }
let badSignature = 0
const srv: Server = createServer((req, res) => {
  let body = ''
  req.on('data', (c) => (body += c))
  req.on('end', () => {
    const url = new URL(req.url!, 'http://x')
    const send = (status: number, j: unknown = {}) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)) }
    if (url.pathname === '/token') {
      const a = new URLSearchParams(body).get('assertion') ?? ''
      const [h, c, s] = a.split('.')
      const ok = createVerify('RSA-SHA256').update(`${h}.${c}`).verify(createPublicKey(publicKey), Buffer.from(s ?? '', 'base64url'))
      if (!ok) { badSignature++; return send(401) }
      if (fault.tokenStatus) return send(fault.tokenStatus)
      return send(200, { access_token: 'tok', expires_in: 3600 })
    }
    if (req.headers.authorization !== 'Bearer tok') return send(401)
    calls.push({ method: req.method!, path: url.pathname, valueInputOption: url.searchParams.get('valueInputOption') })
    if (fault.times > 0 && fault.status) { fault.times--; return send(fault.status) }
    const p = decodeURIComponent(url.pathname)
    if (!p.startsWith(`/v4/spreadsheets/${SID}`)) return send(404)
    const rest = p.slice(`/v4/spreadsheets/${SID}`.length)
    const j = body ? JSON.parse(body) : {}
    if (req.method === 'GET' && rest === '') return send(200, { sheets: [...tabs.keys()].map((title) => ({ properties: { title } })) })
    if (rest === ':batchUpdate') { for (const r of j.requests) tabs.set(r.addSheet.properties.title, []); return send(200) }
    if (rest === '/values:batchUpdate') {
      for (const d of j.data) {
        const m = /^(.+)!A(\d+)(?::P(\d+))?$/.exec(d.range)!; const rows = tabs.get(m[1])!; const start = Number(m[2]) - 1
        d.values.forEach((v: string[], i: number) => { rows[start + i] = v })
      }
      return send(200)
    }
    const app = /^\/values\/(.+)!A:P:append$/.exec(rest)
    if (app && req.method === 'POST') {
      const rows = tabs.get(app[1]); if (!rows) return send(400)
      const first = rows.length + 1; for (const v of j.values) rows.push(v)
      if (fault.dropAfterAppend > 0) { fault.dropAfterAppend--; return send(503) } // stored, but the caller is told it failed
      return send(200, { updates: { updatedRange: `${app[1]}!A${first}:P${first + j.values.length - 1}` } })
    }
    const col = /^\/values\/(.+)!L1:L20000$/.exec(rest)
    if (col) return send(200, { values: (tabs.get(col[1]) ?? []).map((r) => [r?.[11] ?? '']) })
    send(404)
  })
})
await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${(srv.address() as any).port}`
process.env.GOOGLE_SHEETS_API_BASE = base
process.env.GOOGLE_TOKEN_URL = `${base}/token`
process.env.RESEND_API_KEY = 'local-fixture'

const { startHarness } = await import('./helpers/harness.mts')
const h = await startHarness()
const { p } = h
const { signedIn } = await import('./helpers/roleConfig.mts')
const { installAuditStore } = await import('../src/lib/rbac/audit-store/install.ts')
await installAuditStore(p)
const C = await import('../src/lib/obs/capture.ts')
const R = await import('../src/lib/obs/redact.ts')
const W = await import('../src/lib/obs/worker.ts')
const S = await import('../src/lib/obs/store.ts')
const drain = async () => { await C.flushCaptures(15000); await S.flushErrorBacklog(p) }
const { TABS } = await import('../src/lib/obs/sheets.ts')
const mails: { to: string; subject: string; text: string }[] = []
const realFetch = globalThis.fetch
globalThis.fetch = (async (u: any, o: any) => {
  if (String(u).startsWith(base)) return realFetch(u, o)
  const b = JSON.parse(String(o.body)); mails.push({ to: [].concat(b.to).join(','), subject: b.subject, text: b.text }); return Response.json({ id: 'x' })
}) as any
after(async () => { globalThis.fetch = realFetch; await h.stop(); srv.close() })
await p.updateGlobal({ slug: 'email-settings', data: { provider: 'resend', senderEmail: 'store@example.org' } })

const PASS = 'Tq7#vLm9-Xe2!ok'
const mk = async (role: string) => { const u: any = await p.create({ collection: 'users', context: { staffService: true, generatedSecret: true }, data: { email: `${role}-obs@s.example`, password: PASS, role, name: role } as any }); return signedIn({ ...u, collection: 'users' }) as any }
const sa = await mk('superAdmin'), om = await mk('orderManager')
const events = async (where: any = {}) => (await p.find({ collection: 'error-events' as any, overrideAccess: true, pagination: false, limit: 500, where })).docs as any[]
const one = async (fp: string) => (await events({ fingerprint: { equals: fp } }))[0]
const cap = async (i: Partial<Parameters<typeof C.captureError>[0]> = {}) => { C.captureError({ category: 'payment', module: 'test', operation: '/x', message: 'Boom', ...i } as any); await drain() }
const KEY = JSON.stringify({ type: 'service_account', client_email: 'sa@proj.iam.gserviceaccount.com', private_key: privateKey, token_uri: 'https://oauth2.googleapis.com/token' })
const URL_ = `https://docs.google.com/spreadsheets/d/${SID}/edit#gid=0`
const configure = (extra: any = {}) => p.updateGlobal({ slug: 'observability-settings' as any, user: sa, overrideAccess: false, data: { enabled: true, sheetUrl: URL_, serviceAccountKey: KEY, ...extra } })
const later = (min: number) => new Date(Date.now() + min * 60_000)

// ---------------- redaction ----------------
test('redaction removes every secret and personal-data class before anything is stored', () => {
  const dirty = [
    'Authorization: Bearer abc.def.ghi', 'cookie: payload-token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sigsigsig', 'sk_live_51HabcdefGHIJKL', 'whsec_abcdef123456', 'pi_3Nabc123XYZ_secret_Q9w8e7r6t5',
    'password=hunter2hunter2', 'token: 9f8e7d6c5b4a39281706f5e4d3c2b1a0', 'user maria.garcia@example.com failed', 'call +91 98765 43210 now', 'UTR 402912345678 mismatch',
    'upi_reference=ABC123456789', 'https://x.r2.cloudflarestorage.com/payment-proofs/abc.png?X-Amz-Signature=deadbeef', 'GET /track?order=1&token=secretvalue123', 'pay me at rahul@okhdfcbank',
    '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBg\n-----END PRIVATE KEY-----', '4242 4242 4242 4242',
  ].join('\n')
  const out = R.scrub(dirty, 5000)
  for (const bad of ['hunter2', 'abc.def.ghi', 'eyJhbGci', 'sk_live_51', 'whsec_abc', '_secret_Q9w8', 'maria.garcia', '98765', '402912345678', 'ABC123456789', 'deadbeef', 'secretvalue123', 'rahul@', 'MIIEvQ', '9f8e7d6c5b4a', '4242 4242']) assert.ok(!out.includes(bad), `leaked ${bad}: ${out}`)
  const ev = C.buildEvent({ category: 'payment', module: 'm', error: Object.assign(new Error('failed for maria@example.com token=abcd1234efgh'), {}), context: { orderId: 42, password: 'x', email: 'a@b.co', body: '{"card":1}', route: '/store/checkout?token=zzz' } })
  assert.ok(!JSON.stringify(ev).includes('maria@') && !JSON.stringify(ev).includes('abcd1234efgh') && !JSON.stringify(ev).includes('card'))
  assert.equal(ev.entityRef, 'order:42')
  assert.ok(!/\/(home|root)\//.test(ev.stack), 'no absolute paths in stacks')
  assert.ok(R.scrub('x'.repeat(2000)).length <= 500)
})

test('fingerprint: same problem with different ids/numbers is one problem; different module or message is another', () => {
  const f = (m: string, mod = 'a') => C.buildEvent({ category: 'order', module: mod, operation: '/o', message: m }).fingerprint
  assert.equal(f('Order 123 could not be released'), f('Order 98765 could not be released'))
  assert.notEqual(f('Order 1 could not be released'), f('Order 1 could not be shipped'))
  assert.notEqual(f('same'), f('same', 'b'))
})

// ---------------- capture + store ----------------
test('capture stores one redacted row per problem; repeats only count; the sample stays bounded; a flood stays one row', async () => {
  await cap({ message: 'Stock release failed for order 11', module: 'inv', category: 'inventory', context: { orderId: 11 } })
  const fp = C.buildEvent({ category: 'inventory', module: 'inv', operation: '/x', message: 'Stock release failed for order 11' }).fingerprint
  let r = await one(fp)
  assert.ok(r); assert.equal(r.occurrences, 1); assert.equal(r.status, 'open'); assert.equal(r.sheetState, 'pending'); assert.equal(r.entityRef, 'order:11')
  for (let i = 0; i < 300; i++) C.captureError({ category: 'inventory', module: 'inv', operation: '/x', message: `Stock release failed for order ${i}` })
  await drain()
  r = await one(fp)
  assert.equal((await events({ fingerprint: { equals: fp } })).length, 1)
  assert.ok(r.occurrences >= 150, 'counted (bounded queue may drop the oldest under extreme bursts): ' + r.occurrences)
  assert.ok(r.recent.length <= W.MAX_ATTEMPTS * 0 + 20, 'recent sample is capped')
  assert.ok(C.obsStats().queued === 0)
})

test('severity only escalates; a resolved problem that returns is open again; info is never sent to Sheets', async () => {
  await cap({ message: 'Slow thing 1', module: 'esc', severity: 'warning' })
  const fp = C.buildEvent({ category: 'payment', module: 'esc', operation: '/x', message: 'Slow thing 1' }).fingerprint
  await cap({ message: 'Slow thing 2', module: 'esc', severity: 'error' })
  assert.equal((await one(fp)).severity, 'error')
  await cap({ message: 'Slow thing 3', module: 'esc', severity: 'warning' })
  assert.equal((await one(fp)).severity, 'error', 'not lowered')
  const row = await one(fp)
  await p.update({ collection: 'error-events' as any, id: row.id, overrideAccess: true, data: { status: 'resolved', resolvedAt: new Date().toISOString() } as any })
  await cap({ message: 'Slow thing 4', module: 'esc', severity: 'warning' })
  assert.equal((await one(fp)).status, 'open')
  await cap({ message: 'FYI only', module: 'infomod', severity: 'info' })
  const info = await one(C.buildEvent({ category: 'payment', module: 'infomod', operation: '/x', message: 'FYI only' }).fingerprint)
  assert.equal(info.sheetState, 'skipped')
})

test('non-blocking: a throwing, slow or missing sink never throws, waits, or recurses', async () => {
  const good = (C as any)
  let writes = 0
  C.installErrorSink({ write: async () => { writes++; throw new Error('db down') } })
  const t0 = Date.now()
  for (let i = 0; i < 5; i++) assert.doesNotThrow(() => C.captureError({ category: 'system', module: 'nb', message: 'x' + i }))
  assert.ok(Date.now() - t0 < 50, 'caller is not delayed')
  await C.flushCaptures(); assert.ok(writes >= 1); assert.ok(C.obsStats().failures >= 1)
  C.installErrorSink({ write: () => new Promise(() => undefined) }) // hangs forever
  const t1 = Date.now(); C.captureError({ category: 'system', module: 'nb', message: 'hang' }); assert.ok(Date.now() - t1 < 50)
  await C.flushCaptures(3000)
  C.installErrorSink(null)
  assert.doesNotThrow(() => C.captureError({ category: 'system', module: 'nb', message: 'nosink' }))
  const nasty: any = { get message() { throw new Error('getter exploded') } }
  assert.doesNotThrow(() => C.captureError({ category: 'system', module: 'nb', error: nasty }))
  // reconnect: memory-kept events are stored again
  const { installObservability } = await import('../src/lib/obs/install.ts')
  installObservability(p); await drain()
  const rows = await events({ module: { equals: 'nb' } })
  assert.ok(rows.length >= 2, 'kept events were stored after the database came back')
  void good
})

test('expected outcomes are not errors; unexpected 5xx and exceptions through withCapture are', async () => {
  const { withCapture } = await import('../src/lib/obs/route.ts')
  const mkReq = (path: string) => new Request('http://localhost:3000' + path, { method: 'POST' })
  await assert.rejects(withCapture('t-route', async () => { throw Object.assign(new Error('bad input'), { status: 400 }) }, 'checkout')(mkReq('/store/checkout')))
  await assert.rejects(withCapture('t-route', async () => { throw new Error('kaboom 7') }, 'checkout')(mkReq('/store/checkout')))
  assert.equal((await withCapture('t-route', async () => new Response('x', { status: 503 }), 'payment')(mkReq('/store/webhook'))).status, 503)
  assert.equal((await withCapture('t-route', async () => new Response('x', { status: 402 }), 'payment')(mkReq('/store/webhook'))).status, 402)
  await drain()
  const rows = await events({ module: { equals: 't-route' } })
  assert.equal(rows.length, 2); assert.deepEqual(rows.map((r) => r.category).sort(), ['checkout', 'payment'])
  assert.equal(C.categoryForRoute('/store/upi-proof'), 'upi'); assert.equal(C.categoryForRoute('/store/cron/expire-orders'), 'system')
})

test('swallow: a swallowed failure resolves to the fallback and still lands in the errors collection; expected 4xx is not recorded', async () => {
  const boom = () => Promise.reject(new Error('release failed for order 42'))
  assert.equal(await boom().catch(C.swallow('order', 't-swallow', 'releaseReceipt')), undefined)
  assert.equal(await boom().catch(C.swallow('order', 't-swallow', 'lookup', null)), null)
  await Promise.reject(Object.assign(new Error('not found'), { status: 404 })).catch(C.swallow('order', 't-swallow', 'expected'))
  assert.doesNotThrow(() => C.swallow('email', 't-swallow', 'sync')(new Error('mail down')))
  await drain()
  const rows = await events({ module: { equals: 't-swallow' } })
  const byOp = Object.fromEntries(rows.map((r) => [r.operation, r]))
  assert.ok(byOp.releaseReceipt, 'row stored'); assert.equal(byOp.releaseReceipt.category, 'order'); assert.equal(byOp.releaseReceipt.severity, 'warning')
  assert.equal(byOp.releaseReceipt.status, 'open'); assert.equal(byOp.releaseReceipt.sheetState, 'pending'); assert.match(byOp.releaseReceipt.message, /release failed/)
  assert.ok(byOp.lookup && byOp.sync, 'each operation is its own row')
  assert.equal(byOp.expected, undefined, '4xx is not an error')
  // the same operation failing again only counts
  await boom().catch(C.swallow('order', 't-swallow', 'releaseReceipt'))
  await drain()
  const again = (await events({ module: { equals: 't-swallow' }, operation: { equals: 'releaseReceipt' } }))
  assert.equal(again.length, 1); assert.equal(again[0].occurrences, 2)
})

// ---------------- settings ----------------
test('settings: Super Admin only; link and key validated; key encrypted, write-only; audited without secrets', async () => {
  await assert.rejects(p.updateGlobal({ slug: 'observability-settings' as any, user: om, overrideAccess: false, data: { enabled: false } }))
  await assert.rejects(p.findGlobal({ slug: 'observability-settings' as any, user: om, overrideAccess: false }))
  await assert.rejects(configure({ sheetUrl: 'https://evil.example/spreadsheets/d/' + SID }), /Google Sheet/)
  await assert.rejects(configure({ serviceAccountKey: '{"client_email":"a@b.iam.gserviceaccount.com"}' }), /valid Google service-account/)
  await assert.rejects(p.updateGlobal({ slug: 'observability-settings' as any, user: sa, overrideAccess: false, data: { enabled: true, sheetUrl: '', serviceAccountKey: '' } }), /sheet link/)
  await configure()
  const shown: any = await p.findGlobal({ slug: 'observability-settings' as any, user: sa, overrideAccess: false })
  assert.equal(shown.serviceAccountKey, ''); assert.equal(shown.keySet, true); assert.equal(shown.spreadsheetId, SID); assert.equal(shown.serviceAccountEmail, 'sa@proj.iam.gserviceaccount.com'); assert.equal(shown.sheetUrl, URL_)
  const raw: any = await p.findGlobal({ slug: 'observability-settings' as any, overrideAccess: true, context: { readSecrets: true } })
  assert.match(raw.serviceAccountKey, /^enc:/); assert.ok(!raw.serviceAccountKey.includes('PRIVATE KEY'))
  await configure({ serviceAccountKey: '' }) // blank keeps the saved key
  assert.equal(((await p.findGlobal({ slug: 'observability-settings' as any, overrideAccess: true })) as any).keySet, true)
  const ev = (await p.find({ collection: 'audit-log', overrideAccess: true, limit: 50, where: { action: { equals: 'system.observability.change' } } as any })).docs as any[]
  assert.ok(ev.length >= 2); assert.ok(!JSON.stringify(ev).includes('PRIVATE') && !JSON.stringify(ev).includes(SID) && !JSON.stringify(ev).includes('enc:'))
})

// ---------------- delivery ----------------
test('delivery: tabs and headers are created; new problems go to their tab and the overview; repeats update the overview row in place', async () => {
  for (const r of await events()) await p.update({ collection: 'error-events' as any, id: r.id, overrideAccess: true, data: { sheetState: 'skipped' } as any }) // isolate from earlier tests
  await cap({ category: 'checkout', module: 'deliv', operation: '/store/checkout', message: '=HYPERLINK("http://evil","x") failed', context: { orderId: 5 } })
  const fp = C.buildEvent({ category: 'checkout', module: 'deliv', operation: '/store/checkout', message: '=HYPERLINK("http://evil","x") failed' }).fingerprint
  const res = await W.runSheetsDelivery(p, { now: later(1) })
  assert.equal(res.sent, 1, JSON.stringify(res))
  for (const t of TABS) assert.ok(tabs.has(t), 'tab ' + t)
  assert.equal(tabs.get('ERROR_OVERVIEW')![0][0], 'Time (UTC)')
  assert.equal(tabs.get('CHECKOUT_ERRORS')!.length, 2); assert.equal(tabs.get('ERROR_OVERVIEW')!.length, 2)
  const row = tabs.get('CHECKOUT_ERRORS')![1]
  assert.equal(row[11], fp); assert.equal(row[10], 'order:5'); assert.equal(row[14], '1'); assert.equal(row[15], 'open')
  assert.ok(calls.filter((c) => c.valueInputOption).every((c) => c.valueInputOption === 'RAW'), 'values are never parsed as formulas')
  assert.equal(badSignature, 0, 'the token request was signed with the service-account key')
  const st: any = await p.findGlobal({ slug: 'observability-settings' as any, overrideAccess: true }); assert.ok(st.lastDeliveryAt); assert.equal(st.lastDeliveryError ?? null, null)
  // repeat: only the overview row changes, no new rows (storm mode waits 5 minutes)
  await cap({ category: 'checkout', module: 'deliv', operation: '/store/checkout', message: '=HYPERLINK("http://evil","x") failed' })
  assert.equal((await W.runSheetsDelivery(p, { now: later(2) })).claimed, 0, 'within the 5-minute re-send gap')
  assert.equal((await W.runSheetsDelivery(p, { now: later(7) })).sent, 1)
  assert.equal(tabs.get('CHECKOUT_ERRORS')!.length, 2); assert.equal(tabs.get('ERROR_OVERVIEW')!.length, 2)
  assert.equal(tabs.get('ERROR_OVERVIEW')![1][14], '2')
  assert.equal((await W.runSheetsDelivery(p, { now: later(8) })).claimed, 0, 'nothing left to send: idempotent')
})

test('delivery: quota and outages back off and recover without loss; an outage is reported in the sheet afterwards', async () => {
  await cap({ category: 'email', module: 'retry', message: 'SMTP gave up' })
  fault.status = 429; fault.times = 99
  const r1 = await W.runSheetsDelivery(p, { now: later(1) })
  assert.equal(r1.failed, 1); assert.match(r1.error ?? '', /429/)
  const fp = C.buildEvent({ category: 'email', module: 'retry', operation: '/x', message: 'SMTP gave up' }).fingerprint
  const row = await one(fp)
  assert.equal(row.sheetState, 'pending'); assert.ok(new Date(row.sheetNextAttemptAt).getTime() > Date.now())
  assert.equal((await W.runSheetsDelivery(p, { now: later(1) })).claimed, 0, 'backoff respected')
  fault.times = 0
  const r2 = await W.runSheetsDelivery(p, { now: later(30) })
  assert.equal(r2.sent, 1); assert.equal(tabs.get('EMAIL_ERRORS')!.length, 2)
  assert.ok(tabs.get('SHEETS_DELIVERY_ERRORS')!.length >= 2, 'the outage was written to SHEETS_DELIVERY_ERRORS')
  assert.equal(((await p.findGlobal({ slug: 'observability-settings' as any, overrideAccess: true })) as any).failuresSinceOk, 0)
})

test('delivery: an append that succeeded but was reported as failed does not create a duplicate row', async () => {
  await cap({ category: 'order', module: 'dup', message: 'Cancel failed' })
  fault.dropAfterAppend = 1
  const r1 = await W.runSheetsDelivery(p, { now: later(1) })
  assert.equal(r1.failed, 1)
  const before = tabs.get('ORDER_ERRORS')!.length
  const r2 = await W.runSheetsDelivery(p, { now: later(60) })
  assert.equal(r2.sent, 1)
  const fp = C.buildEvent({ category: 'order', module: 'dup', operation: '/x', message: 'Cancel failed' }).fingerprint
  assert.equal(tabs.get('ORDER_ERRORS')!.filter((r) => r[11] === fp).length, 1)
  assert.ok(tabs.get('ORDER_ERRORS')!.length <= before + 0 + 1)
  assert.equal(tabs.get('ERROR_OVERVIEW')!.filter((r) => r[11] === fp).length, 1)
})

test('delivery: after MAX attempts a row is dead-lettered, a Super Admin can re-queue it, an independent alert is raised', async () => {
  await cap({ category: 'api_server', module: 'dlq', message: 'Always failing' })
  const fp = C.buildEvent({ category: 'api_server', module: 'dlq', operation: '/x', message: 'Always failing' }).fingerprint
  fault.status = 500; fault.times = 9999
  let t = 1
  for (let i = 0; i < W.MAX_ATTEMPTS + 2; i++) { await W.runSheetsDelivery(p, { now: later((t += 400)) }) }
  const row = await one(fp)
  assert.equal(row.sheetState, 'dead'); assert.equal(row.sheetAttempts >= W.MAX_ATTEMPTS, true)
  assert.ok(mails.some((m) => m.subject.includes('not reaching the Google Sheet')), 'alert email to Super Admins')
  assert.ok(!mails.some((m) => m.text.includes('Always failing')), 'alerts carry no error text')
  const notes = (await p.find({ collection: 'staff-notifications', overrideAccess: true, where: { type: { equals: 'system_error' } } as any })).totalDocs
  assert.ok(notes >= 1)
  fault.times = 0
  const rq = await handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api/error-events/requeue-dead', { method: 'POST', headers: { Authorization: `JWT ${(await login(sa.email))}`, Origin: 'http://localhost:3000', 'content-type': 'application/json' }, body: '{}' }) })
  assert.equal(rq.status, 200)
  assert.equal((await W.runSheetsDelivery(p, { now: later(t + 1000) })).sent >= 1, true)
  assert.equal((await one(fp)).sheetState, 'sent')
})

test('delivery: wrong key or unshared sheet is a clear, slow-retry failure; disabled or unconfigured sends nothing', async () => {
  await cap({ category: 'auth', module: 'auth-fail', message: 'Login handler failed' })
  fault.tokenStatus = 401
  const r = await W.runSheetsDelivery(p, { now: later(5000) })
  assert.equal(r.failed, 1); assert.match(r.error ?? '', /refused the key/)
  fault.tokenStatus = 0
  const before = calls.length
  await configure({ enabled: false })
  assert.equal((await W.runSheetsDelivery(p, { now: later(9000) })).skipped, 'disabled')
  assert.equal(calls.length, before, 'no call to Google while disabled')
  await configure({ enabled: true })
})

test('critical errors alert Super Admins once an hour, independent of Sheets; no details in the alert', async () => {
  mails.length = 0
  await cap({ category: 'payment', severity: 'critical', module: 'crit', message: 'Webhook processing failed for 9' })
  await cap({ category: 'payment', severity: 'critical', module: 'crit', message: 'Webhook processing failed for 10' })
  await new Promise((r) => setTimeout(r, 200))
  const alerts = mails.filter((m) => m.subject.includes('critical error'))
  assert.equal(alerts.length >= 1 && alerts.every((m) => !m.text.includes('Webhook')), true)
  assert.equal(new Set(alerts.map((m) => m.to)).size, alerts.length, 'one email per Super Admin, not per repeat')
})

test('status endpoints: Super Admin only, same-origin, audited; resolving queues a sheet refresh; retention purges old rows', async () => {
  await cap({ category: 'cms_admin', module: 'st', message: 'Hook failed' })
  const row = await one(C.buildEvent({ category: 'cms_admin', module: 'st', operation: '/x', message: 'Hook failed' }).fingerprint)
  const call = async (who: any, status: string, origin = 'http://localhost:3000') => handleEndpoints({ config: p.config, request: new Request(`http://localhost:3000/api/error-events/${row.id}/status`, { method: 'POST', headers: { Authorization: `JWT ${await login(who.email)}`, Origin: origin, 'content-type': 'application/json' }, body: JSON.stringify({ status }) }) })
  assert.equal((await call(om, 'resolved')).status, 403)
  assert.equal((await call(sa, 'resolved', 'https://evil.example')).status, 403)
  assert.equal((await call(sa, 'bogus')).status, 400)
  assert.equal((await call(sa, 'acknowledged')).status, 200)
  assert.equal((await one(row.fingerprint)).status, 'acknowledged')
  assert.equal((await call(sa, 'resolved')).status, 200)
  assert.ok((await p.find({ collection: 'audit-log', overrideAccess: true, where: { action: { equals: 'system.error.status' } } as any })).totalDocs >= 2)
  await assert.rejects(p.update({ collection: 'error-events' as any, id: row.id, user: sa, overrideAccess: false, data: { status: 'open' } as any }), undefined, 'no direct update')
  // retention: resolved >90d and anything >180d are removed
  await p.update({ collection: 'error-events' as any, id: row.id, overrideAccess: true, data: { lastSeenAt: new Date(Date.now() - 100 * 86_400_000).toISOString(), status: 'resolved' } as any })
  assert.ok((await W.purgeOldErrors(p)) >= 1)
  assert.equal((await events({ id: { equals: row.id } })).length, 0)
})

test('test button endpoint: Super Admin only; stores a real row; clicking again counts instead of adding; critical is not allowed', async () => {
  const call = async (who: any, body: any, origin = 'http://localhost:3000') => handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api/error-events/test', { method: 'POST', headers: { Authorization: `JWT ${await login(who.email)}`, Origin: origin, 'content-type': 'application/json' }, body: JSON.stringify(body) }) })
  assert.equal((await call(om, {})).status, 403)
  assert.equal((await call(sa, {}, 'https://evil.example')).status, 403)
  const first: any = await (await call(sa, { severity: 'error' })).json()
  assert.equal(first.ok, true); assert.equal(first.severity, 'error'); assert.equal(first.occurrences, 1); assert.equal(first.sheetState, 'pending')
  const again: any = await (await call(sa, { severity: 'error' })).json()
  assert.equal(again.id, first.id); assert.equal(again.occurrences, 2)
  const crit: any = await (await call(sa, { severity: 'critical' })).json() // falls back to warning: a test must never email Super Admins
  assert.equal(crit.severity, 'warning')
  const info: any = await (await call(sa, { severity: 'info' })).json()
  assert.equal(info.sheetState, 'skipped')
  const rows = await events({ module: { equals: 'admin-test' } })
  assert.deepEqual(rows.map((r) => r.operation).sort(), ['test-button-error', 'test-button-info', 'test-button-warning'])
})

test('endpoints that answer their own 5xx, or throw, are recorded; 4xx and fine answers are not', async () => {
  const { captureCollectionEndpoints } = await import('../src/lib/obs/endpoints.ts')
  const mk = (handler: any) => (captureCollectionEndpoints([{ slug: 't-ep', fields: [], endpoints: [{ path: '/a', method: 'get', handler }] } as any])[0].endpoints as any[])[0].handler
  const req = { url: 'http://localhost:3000/api/t-ep/a' }
  assert.equal((await mk(async () => new Response(null, { status: 500 }))(req)).status, 500)
  assert.equal((await mk(async () => new Response(null, { status: 403 }))(req)).status, 403)
  assert.equal((await mk(async () => new Response('ok'))(req)).status, 200)
  await assert.rejects(mk(async () => { throw new Error('endpoint exploded') })(req))
  await drain()
  const rows = await events({ module: { equals: 'endpoint:t-ep' } })
  assert.equal(rows.length, 2, 'one for the 500 answer, one for the exception; nothing for 403 or 200')
  assert.ok(rows.some((r) => /exploded/.test(r.message)) && rows.some((r) => /Response 500/.test(r.message)))
})

test('email failures are recorded where every email passes: setup problems as error, with no recipient stored', async () => {
  const { sendEmail } = await import('../src/lib/email.ts')
  await p.updateGlobal({ slug: 'email-settings', data: { provider: 'none' } as any, overrideAccess: true })
  const res = await sendEmail(p, { to: 'someone.private@example.org', kind: 't-mail', subject: 's', text: 't', html: '<p>t</p>' })
  assert.equal(res.ok, false)
  await drain()
  const rows = await events({ module: { equals: 'email' }, operation: { contains: 't-mail' } })
  assert.equal(rows.length, 1)
  assert.equal(res.failure, 'config'); assert.equal(rows[0].category, 'email'); assert.equal(rows[0].severity, 'error'); assert.match(rows[0].message, /Email send failed/)
  assert.ok(!JSON.stringify(rows[0]).includes('someone.private'), 'recipient address is not stored')
})

test('configuration problems are errors: pure environment check, stored once per problem, hourly gap', async () => {
  const K = await import('../src/lib/obs/config.ts')
  const bad = K.checkEnvironment({ NODE_ENV: 'production', NEXT_PUBLIC_SITE_URL: 'http://localhost:3000', DATABASE_URI: 'file:./x.db' } as any)
  const ops = bad.map((f) => f.operation).sort()
  assert.deepEqual(ops, ['CRON_SECRET', 'DATABASE_URI', 'ENCRYPTION_KEY', 'NEXT_PUBLIC_SITE_URL', 'ORDER_LINK_SECRET', 'TRUST_PROXY'])
  assert.deepEqual(K.checkEnvironment({ NODE_ENV: 'production', ENCRYPTION_KEY: 'a'.repeat(64), CRON_SECRET: 'x', ORDER_LINK_SECRET: 'y', NEXT_PUBLIC_SITE_URL: 'https://shop.example.com', DATABASE_URI: 'postgres://u:p@h/db', TRUST_PROXY: 'true' } as any), [])
  assert.equal(K.checkEnvironment({ ENCRYPTION_KEY: 'short', CRON_SECRET: 'x', ORDER_LINK_SECRET: 'y' } as any)[0].operation, 'ENCRYPTION_KEY') // dev: only the key and the secrets are required
  K.resetConfigCheckGap()
  const env = { NODE_ENV: 'development', CRON_SECRET: 'x', ORDER_LINK_SECRET: 'y' } as any // no ENCRYPTION_KEY
  const found = await K.runConfigCheck(p, { env, now: 1_000_000 })
  assert.ok(found.some((f) => f.operation === 'ENCRYPTION_KEY'))
  assert.deepEqual(await K.runConfigCheck(p, { env, now: 1_000_000 + 60_000 }), [], 'inside the hourly gap nothing is re-recorded')
  assert.ok((await K.runConfigCheck(p, { env, now: 1_000_000 + 2 * 3_600_000 })).length > 0, 'after the gap it runs again')
  await drain()
  const row = (await events({ module: { equals: 'config' }, operation: { equals: 'ENCRYPTION_KEY' } }))
  assert.equal(row.length, 1); assert.equal(row[0].occurrences, 2); assert.equal(row[0].severity, 'error')
  K.resetConfigCheckGap()
})

test('concurrency (Postgres): two workers never send the same row twice', async () => {
  if (!(p.db as any).pool) return
  for (let i = 0; i < 6; i++) await cap({ category: 'system', module: 'conc', message: `Distinct failure number ${i} ` + 'abcdefghij'[i] })
  const before = (tabs.get('SYSTEM_ERRORS') ?? [[]]).length
  const [a, b] = await Promise.all([W.runSheetsDelivery(p, { now: later(20000) }), W.runSheetsDelivery(p, { now: later(20000) })])
  assert.equal(a.sent + b.sent >= 6, true, JSON.stringify([a, b]))
  const fps = (tabs.get('SYSTEM_ERRORS') ?? []).slice(1).map((r) => r[11])
  assert.equal(new Set(fps).size, fps.length, 'no duplicate rows')
  assert.ok(before >= 1)
})

async function login(email: string) {
  const r = await handleEndpoints({ config: p.config, request: new Request('http://localhost:3000/api/users/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASS }) }) })
  return ((await r.json()) as any).token as string
}
