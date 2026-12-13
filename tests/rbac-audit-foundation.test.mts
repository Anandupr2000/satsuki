// B04A: isolated audit foundation — pure unit checks only. No database, no Payload, no network, no files written.
// Run: node --import tsx --test tests/rbac-audit-foundation.test.mts   (or: tsx --test tests/rbac-audit-foundation.test.mts)
// Fake secrets are assembled at runtime and assertions never print them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const F = await import('../src/lib/rbac/audit-foundation/index.ts')
const B02 = await import('../src/lib/rbac/audit.ts')

const NOW = new Date('2026-12-09T10:00:00.000Z')
const staff = (extra: Record<string, unknown> = {}) => ({ id: 7, collection: 'users', role: 'superAdmin', status: 'active', name: 'Asha  Menon', permissionVersion: 3, ...extra })
const ctx = (extra: Record<string, unknown> = {}) => ({ actor: staff(), now: NOW, ...extra }) as any
const build = (input: any, c: any = ctx()) => F.buildAuditEvent(c, input)
const ok = (r: any) => { assert.ok(r.ok, 'expected ok, issues: ' + JSON.stringify(r.issues)); return r.event }
const codes = (r: any) => (r.ok ? [] : r.issues.map((i: any) => i.code))

const fake = {
  stripe: () => 'sk_' + 'live_' + 'A1b2C3d4E5f6G7h8I9j0K1l2',
  jwt: () => ['eyJ' + 'hbGciOiJIUzI1NiJ9', 'eyJ' + 'zdWIiOiIxMjM0NTY3ODkwIn0', 'abc123DEF456ghi789'].join('.'),
  card: () => ['4111', '1111', '1111', '1111'].join(''),
  opaque: () => 'q8Zk3Lm9Xv2Rt7Yp1Wn5Bc4Hd6Fg0Js8Ua3Ie',
  pwd: () => 'Tmp-' + 'Pass' + 'word-9!zq',
}
const leaks = (value: unknown, ...secrets: string[]) => {
  const s = JSON.stringify(value)
  for (const [i, x] of secrets.entries()) assert.ok(!s.includes(x), `secret #${i} leaked`)
}

// ---------- catalogue / contract compatibility ----------
test('catalogue covers every B02 reason-required action and flags it as reason-required', () => {
  for (const a of B02.REASON_REQUIRED_ACTIONS) {
    const e = F.DEFAULT_CATALOG.get(a)
    assert.ok(e, 'missing catalogue entry: ' + a)
    assert.equal(e!.reasonRequired, true, a)
  }
  for (const e of F.DEFAULT_CATALOG.values()) assert.ok(F.AUDIT_CATEGORIES.includes(e.category))
})

test('catalogue builder rejects bad names, duplicates, unknown categories and secret-looking allowlist fields', () => {
  const base = { category: 'staff', resource: { type: 'staff', idRequired: true } } as any
  assert.throws(() => F.buildCatalog([{ ...base, action: 'Bad Action' }]))
  assert.throws(() => F.buildCatalog([{ ...base, action: 'staff.x' }, { ...base, action: 'staff.x' }]))
  assert.throws(() => F.buildCatalog([{ ...base, action: 'staff.x', category: 'nope' }]))
  for (const k of ['password', 'resetToken', 'apiKey', 'cardNumber', 'paymentEvidence', 'upiPin', 'sessionId', '__proto__'])
    assert.throws(() => F.buildCatalog([{ ...base, action: 'staff.x', fields: { [k]: 'string' } }]), k)
  assert.throws(() => F.buildCatalog([{ ...base, action: 'staff.x', fields: { nested: { object: { clientSecret: 'string' } } } }]))
  // a definition can add a reason requirement but never remove B02's
  const c = F.buildCatalog([{ ...base, action: 'staff.deactivate', reasonRequired: false }])
  assert.equal(c.get('staff.deactivate')!.reasonRequired, true)
})

test('a valid event has exactly the B02 AuditEvent shape and is accepted by the B02 sink type', async () => {
  const e = ok(build({ action: 'staff.deactivate', resource: { type: 'staff', id: 12 }, reason: '  Left the company  ', before: { status: 'active' }, after: { status: 'inactive' } }))
  assert.deepEqual(Object.keys(e).sort(), ['action', 'actor', 'after', 'at', 'before', 'category', 'correlationId', 'id', 'outcome', 'reason', 'resource'])
  assert.equal(e.at, '2026-12-09T10:00:00.000Z')
  assert.deepEqual(e.actor, { id: 7, role: 'superAdmin', name: 'Asha Menon', permissionVersion: 3, kind: 'staff' })
  assert.equal(e.category, 'staff')
  assert.equal(e.reason, 'Left the company')
  assert.equal(e.outcome, 'success')
  assert.match(e.id, /^[0-9a-f-]{36}$/)
  assert.ok(Object.isFrozen(e) && Object.isFrozen(e.actor) && Object.isFrozen(e.before))
  const sink = new B02.MemoryAuditSink()
  await sink.append(e)
  assert.equal(sink.list().length, 1)
})

// ---------- validation ----------
test('invalid events are rejected with issue codes only (no raw values)', () => {
  const secret = fake.pwd()
  assert.deepEqual(codes(build({ action: 'staff.nope' })), ['UNKNOWN_ACTION'])
  assert.deepEqual(codes(build({ action: 123 as any })), ['UNKNOWN_ACTION'])
  assert.deepEqual(codes(F.buildAuditEvent(ctx(), null as any)), ['INVALID_INPUT'])
  assert.ok(codes(build({ action: 'staff.activate', outcome: 'maybe', reason: 'valid reason', resource: { type: 'staff', id: 1 } })).includes('INVALID_OUTCOME'))
  assert.ok(codes(build({ action: 'staff.activate', reason: 'valid reason', resource: { type: 'order', id: 1 } })).includes('RESOURCE_MISMATCH'))
  assert.ok(codes(build({ action: 'staff.activate', reason: 'valid reason' })).includes('RESOURCE_ID_REQUIRED'))
  for (const id of ['a/b', 'a b', "a'b", '', 'x'.repeat(121), NaN as any, {} as any])
    assert.ok(codes(build({ action: 'staff.activate', reason: 'valid reason', resource: { type: 'staff', id } })).includes('INVALID_RESOURCE_ID'), String(id))
  const r = build({ action: 'staff.activate', reason: secret, resource: { type: 'staff', id: 1 }, extra: secret } as any)
  leaks(r, secret)
})

test('caller input can never supply actor, time, id, category, network or correlation id', () => {
  for (const k of ['actor', 'at', 'id', 'category', 'network', 'correlationId', 'now']) {
    const r = build({ action: 'staff.create', resource: { type: 'staff', id: 1 }, [k]: 'forged' } as any)
    assert.ok(codes(r).includes('UNTRUSTED_FIELD'), k)
  }
})

test('actor rules: staff-only actions refuse anonymous, shoppers, inactive and role-less accounts', () => {
  const base = { action: 'staff.create', resource: { type: 'staff', id: 1 } }
  for (const actor of [null, { id: 1, collection: 'customers', role: 'superAdmin' }, staff({ status: 'inactive' }), staff({ role: '' }), staff({ role: 'god' }), staff({ collection: 'customers' })])
    assert.ok(codes(build(base, ctx({ actor }))).includes('ACTOR_NOT_ALLOWED'), JSON.stringify(actor))
  // legacy roles resolve through the B02 identity rules
  assert.equal(ok(build(base, ctx({ actor: staff({ role: 'admin' }) }))).actor.role, 'superAdmin')
  // security events may have anonymous/system actors
  const anon = ok(build({ action: 'auth.login.failure', outcome: 'failed', after: { attemptCount: 5 } }, ctx({ actor: null })))
  assert.deepEqual(anon.actor, { id: null, role: null, name: null, permissionVersion: null, kind: 'system' })
  const anon2 = ok(build({ action: 'auth.login.failure', outcome: 'failed' }, ctx({ actor: { id: 1, collection: 'customers' } })))
  assert.equal(anon2.actor.kind, 'anonymous')
  assert.equal(anon2.actor.id, null)
})

test('time and correlation id come from trusted context and are validated', () => {
  const input = { action: 'staff.create', resource: { type: 'staff', id: 1 } }
  assert.ok(codes(build(input, ctx({ now: new Date('nope') }))).includes('INVALID_TIME'))
  assert.ok(codes(build(input, ctx({ now: '2026-01-01' }))).includes('INVALID_TIME'))
  assert.ok(codes(build(input, ctx({ correlationId: 'short' }))).includes('INVALID_CORRELATION_ID'))
  assert.ok(codes(build(input, ctx({ correlationId: 'has space and "quotes" ........' }))).includes('INVALID_CORRELATION_ID'))
  assert.equal(ok(build(input, ctx({ correlationId: 'req_12345678' }))).correlationId, 'req_12345678')
  assert.notEqual(ok(build(input)).correlationId, ok(build(input)).correlationId)
})

test('mandatory reasons: every B02 action refuses a missing or too-short reason; others keep it optional', () => {
  for (const action of B02.REASON_REQUIRED_ACTIONS) {
    const e = F.DEFAULT_CATALOG.get(action)!
    const res = e.resource.idRequired ? { type: e.resource.type, id: 'r-1' } : { type: e.resource.type }
    for (const reason of [undefined, '', '    ', 'abcd', 42, null, {}])
      assert.ok(codes(build({ action, resource: res, reason })).includes('REASON_REQUIRED'), `${action} / ${String(reason)}`)
    assert.ok(build({ action, resource: res, reason: 'Approved by owner' }).ok, action)
  }
  assert.equal(ok(build({ action: 'staff.create', resource: { type: 'staff', id: 1 } })).reason, undefined)
  assert.equal(ok(build({ action: 'staff.create', resource: { type: 'staff', id: 1 }, reason: 'word '.repeat(300) })).reason!.length <= 520, true)
})

test('reasons: secret-like content is rejected, emails masked, control characters removed', () => {
  const res = { type: 'staff', id: 1 }
  for (const s of [fake.stripe(), fake.jwt(), fake.opaque(), fake.card(), 'Bearer ' + fake.opaque()])
    assert.ok(codes(build({ action: 'staff.activate', resource: res, reason: 'because ' + s })).includes('REASON_CONTAINS_SECRET'))
  const e = ok(build({ action: 'staff.activate', resource: res, reason: 'asked by priya.nair@example.org\u0000\u202E today' }))
  assert.ok(!e.reason!.includes('priya.nair'))
  assert.ok(!/[\u0000\u202E]/.test(e.reason!))
})

// ---------- redaction ----------
test('redactDeep: nested objects/arrays, secret keys, value patterns', () => {
  const secrets = [fake.stripe(), fake.jwt(), fake.card(), fake.opaque(), fake.pwd()]
  const input = {
    ok: 'fine', n: 5,
    password: secrets[4], nested: { deeper: [{ apiKey: secrets[0] }, { note: 'token ' + secrets[1] }, { x: 'card ' + secrets[2].replace(/(.{4})/g, '$1 ').trim() }] },
    list: [secrets[3], 'Bearer ' + secrets[3], 'postgres://user:' + 'hunter2xx' + '@db.example.org/app', '?token=' + 'abcdef123456'],
    pem: '-----BEGIN ' + 'PRIVATE KEY-----\nMIIBVQIBADANBg\n-----END ' + 'PRIVATE KEY-----',
    upi: 'asha@okhdfcbank', email: 'asha@example.org', evidence: 'raw bytes', screenshot: 'data:image/png;base64,AAAA', paymentResponse: { raw: 'x' },
    cvv: '123', upiPin: '1234', card: { number: secrets[2] },
  }
  const { value, report } = F.redactDeep(input)
  const out = value as any
  leaks(value, ...secrets, 'hunter2xx', 'abcdef123456', 'MIIBVQ', 'asha@', 'raw bytes', 'AAAA')
  assert.equal(out.ok, 'fine'); assert.equal(out.n, 5)
  for (const k of ['password', 'evidence', 'screenshot', 'paymentResponse', 'cvv', 'upiPin', 'card', 'email']) assert.equal(out[k], F.REDACTED, k)
  assert.ok(report.redacted >= 10)
})

test('redactDeep: key matching is word-aware (no false hits on shipping/footprint) but secret words are caught', () => {
  assert.equal(F.isSensitiveKey('shippingAddress'), false)
  assert.equal(F.isSensitiveKey('footprint'), false)
  assert.equal(F.isSensitiveKey('outright'), false)
  for (const k of ['pin', 'upi_pin', 'OTP', 'otpCode', 'utr', 'resetToken', 'x-api-key', 'Authorization', 'stripeSessionId', 'passwordHash', 'webhookSecret', 'cardNumber', 'smtpPass'])
    assert.equal(F.isSensitiveKey(k), true, k)
  assert.equal(F.isPiiKey('customerEmail'), true)
  assert.equal(F.isPiiKey('shippingAddress'), true)
  assert.equal(F.isPiiKey('status'), false)
})

test('redactDeep: UUIDs and short ids are kept; opaque mixed tokens are removed', () => {
  const uuid = '3f2504e0-4f89-41d3-9a0c-0305e82c3301'
  const out: any = F.redactDeep({ id: uuid, ref: 'ORD-1042' }).value
  assert.equal(out.id, uuid); assert.equal(out.ref, 'ORD-1042')
})

test('redactDeep: a truncation can never expose half a secret', () => {
  const s = 'a '.repeat(235) + fake.stripe() + ' tail'
  const out = (F.redactDeep({ s }).value as any).s as string
  assert.ok(!out.includes('sk_'), 'partial secret survived truncation')
  assert.ok(out.length <= 520)
})

test('redactDeep: dangerous keys, circular refs, depth, size, binary, maps, functions, bigint, throwing getters, proxies', () => {
  const polluted = JSON.parse('{"__proto__":{"admin":true},"constructor":{"x":1},"safe":1}')
  const r: any = F.redactDeep(polluted)
  assert.equal(({} as any).admin, undefined)
  assert.equal(Object.keys(r.value).join(), 'safe'); assert.equal(r.report.dropped, 2)

  const circ: any = { a: 1 }; circ.self = circ; circ.list = [circ]
  assert.equal((F.redactDeep(circ).value as any).self, '[circular]')

  let deep: any = { v: 'x' }; for (let i = 0; i < 20; i++) deep = { d: deep }
  assert.ok(JSON.stringify(F.redactDeep(deep).value).includes('[depth limit]'))

  const big = F.redactDeep({ list: Array.from({ length: 500 }, (_, i) => i), obj: Object.fromEntries(Array.from({ length: 500 }, (_, i) => ['k' + i, i])) })
  assert.equal((big.value as any).list.length, 50); assert.equal(Object.keys((big.value as any).obj).length, 50); assert.ok(big.report.truncated >= 2)

  const odd: any = F.redactDeep({ buf: Buffer.from('raw evidence bytes'), map: new Map([['k', 'v']]), set: new Set([1]), fn: () => 1, sym: Symbol('s'), big: 10n, inst: new (class X { a = 1 })(), nan: NaN, d: new Date('x') }).value
  for (const k of ['buf', 'map', 'set', 'fn', 'sym', 'big', 'inst']) assert.equal(odd[k], '[unsupported]', k)
  assert.equal(odd.nan, '[invalid number]'); assert.equal(odd.d, '[invalid date]')

  const getter = { get boom() { throw new Error('boom') }, fine: 1 }
  assert.equal((F.redactDeep(getter).value as any).boom, '[unreadable]')
  const proxy = new Proxy({}, { ownKeys() { throw new Error('nope') }, getPrototypeOf() { return Object.prototype } })
  assert.doesNotThrow(() => F.redactDeep(proxy))
  assert.doesNotThrow(() => F.redactDeep(undefined)); assert.doesNotThrow(() => F.redactDeep(Symbol('x')))
  const cardNum = Number(fake.card())
  assert.equal((F.redactDeep({ n: 1234567, c: cardNum }).value as any).c, F.REDACTED)
})

test('redactDeep: keys that are themselves secrets are not copied', () => {
  const t = fake.opaque()
  const out = F.redactDeep({ [t]: 'v', normal: 'v' }).value as any
  leaks(out, t)
  assert.equal(out.normal, 'v')
})

test('safeError: keeps name/code/redacted message, drops stack and extra properties', () => {
  const t = fake.stripe()
  const err: any = Object.assign(new Error('gateway said ' + t), { code: 'E_GATEWAY', config: { apiKey: t } })
  const s = F.safeError(err)
  leaks(s, t)
  assert.deepEqual(Object.keys(s).sort(), ['code', 'message', 'name'])
  assert.deepEqual(F.safeError(null), { name: 'Error', message: '' })
  const inRedact = F.redactDeep({ e: err }).value as any
  leaks(inRedact, t); assert.equal(inRedact.e.code, 'E_GATEWAY')
})

// ---------- schema allowlisting / minimisation ----------
test('sanitizeBySchema: unknown fields are dropped and never named; wrong types dropped; nested and arrays handled', () => {
  const spec = { status: { enum: ['active', 'inactive'] as const }, count: 'number', when: 'date', who: { object: { email: 'email', phone: 'phone', ids: { array: 'id', max: 2 } } } } as any
  const t = fake.stripe()
  const { value, report } = F.sanitizeBySchema(spec, {
    status: 'active', count: '5', when: '2026-01-02T03:04:05Z', unknownThing: t, password: fake.pwd(),
    who: { email: 'asha.menon@example.org', phone: '+91 98765 43210', ids: [1, 'a-b', 'bad id', 3], extra: 'x' },
  })
  const v: any = value
  assert.equal(v.status, 'active'); assert.equal('count' in v, false)
  assert.equal(v.when, '2026-01-02T03:04:05.000Z')
  assert.equal(v.who.email, 'a***@e***.org'); assert.match(v.who.phone, /^\*+10$/)
  assert.deepEqual(v.who.ids, [1, 'a-b'])
  assert.ok(!('unknownThing' in v) && !('password' in v) && !('extra' in v.who))
  leaks(v, t, 'asha.menon', '98765')
  assert.ok(report.dropped >= 4)
  assert.equal(F.sanitizeBySchema(spec, { status: 'hacked' }).value!.status, undefined)
})

test('sanitizeBySchema: unsupported inputs fail safe (undefined + counted), never throw', () => {
  const spec = { a: 'string' } as any
  for (const bad of [null, 'str', 5, [1], new Map(), Buffer.from('x'), () => 1, Symbol('x')]) {
    const r = F.sanitizeBySchema(spec, bad as any)
    assert.equal(r.value, undefined); assert.ok(r.report.dropped >= 1)
  }
  assert.equal(F.sanitizeBySchema(undefined, { a: 1 }).value, undefined)
  assert.equal(F.sanitizeBySchema(spec, undefined).report.dropped, 0)
  const trap = new Proxy({ a: 'x' }, { get() { throw new Error('trap') } })
  assert.doesNotThrow(() => F.sanitizeBySchema(spec, trap))
  assert.equal(F.sanitizeBySchema({ e: 'email', s: 'string' } as any, { e: 'not-an-email', s: 'ok' }).value!.e, F.REDACTED)
})

test('allowlisted string values are still scanned for secrets and truncated', () => {
  const t = fake.stripe()
  const v: any = F.sanitizeBySchema({ note: 'text', short: 'string' } as any, { note: 'see ' + t, short: 'y'.repeat(400) }).value
  leaks(v, t)
  assert.ok(v.short.length <= 220)
})

test('events: before/after keep only allowlisted fields; secrets and unknown data never reach the event', () => {
  const t = fake.stripe(), p = fake.pwd()
  const r = build({
    action: 'payment.manualConfirm', resource: { type: 'order', id: 'ORD-1' }, reason: 'Bank credit verified',
    before: { status: 'awaiting_payment', paymentStatus: 'unpaid', stripeSessionId: 'cs_x', evidence: 'raw', password: p },
    after: { status: 'paid', paymentStatus: 'paid', confirmedVia: 'manual', amountPaid: 1500, paidAt: NOW, token: t, card: { n: fake.card() }, customerEmail: 'a@b.org' },
  })
  const e = ok(r)
  assert.deepEqual(Object.keys(e.before!).sort(), ['paymentStatus', 'status'])
  assert.deepEqual(Object.keys(e.after!).sort(), ['amountPaid', 'confirmedVia', 'paidAt', 'paymentStatus', 'status'])
  leaks(e, t, p, fake.card(), 'a@b.org', 'raw')
  assert.ok(r.ok && r.report.dropped >= 5)
  // action without a field schema: nothing survives
  const none = ok(build({ action: 'auth.logout', resource: { type: 'staff', id: 1 }, before: { a: 1 }, after: { password: p } }))
  assert.equal(none.before, undefined); assert.equal(none.after, undefined); leaks(none, p)
  // shipping correction keeps no address lines or recipient
  const ship = ok(build({ action: 'order.shipping.correct', resource: { type: 'order', id: 'ORD-1' }, reason: 'Customer asked', after: { line1: '12 MG Road', recipient: 'Asha', city: 'Kochi', postalCode: '682001' } }))
  assert.deepEqual(ship.after, { city: 'Kochi', postalCode: '682001' })
})

// ---------- network ----------
test('restricted network detail: only for security-relevant actions, validated and minimal', () => {
  const net = { ip: '203.0.113.9', userAgent: 'Mozilla/5.0\u0000\n(X11)' + 'z'.repeat(400) }
  const sec = ok(build({ action: 'auth.login.success', resource: { type: 'staff', id: 7 } }, ctx({ network: net })))
  assert.equal(sec.network!.ip, '203.0.113.9'); assert.ok(sec.network!.userAgent!.length <= 200); assert.ok(!/[\u0000\n]/.test(sec.network!.userAgent!))
  assert.equal(ok(build({ action: 'staff.create', resource: { type: 'staff', id: 1 } }, ctx({ network: net }))).network, undefined)
  assert.equal(ok(build({ action: 'auth.logout', resource: { type: 'staff', id: 1 } }, ctx({ network: { ip: 'not an ip; DROP', userAgent: 5 } }))).network, undefined)
  assert.equal(ok(build({ action: 'auth.logout', resource: { type: 'staff', id: 1 } }, ctx({ network: { ip: '2001:db8::1' } }))).network!.ip, '2001:db8::1')
})

// ---------- writer ----------
test('writer: append-only API, validated event stored once, caller req passed through, time from clock', async () => {
  const sink = new B02.MemoryAuditSink()
  const seen: any[] = []
  const spy = { append: async (e: any, c: any) => { seen.push(c); return sink.append(e) } }
  const w = F.createAuditWriter({ sink: spy as any, clock: () => NOW })
  assert.deepEqual(Object.keys(w), ['record']); assert.ok(Object.isFrozen(w))
  const req = { tx: 1 }
  const e = await w.record({ actor: staff(), req }, { action: 'staff.deactivate', resource: { type: 'staff', id: 3 }, reason: 'Contract ended' })
  assert.equal(sink.list().length, 1); assert.equal(sink.list()[0].id, e.id)
  assert.equal(seen[0].req, req); assert.equal(e.at, NOW.toISOString())
  await assert.rejects(w.record({ actor: staff() }, { action: 'staff.deactivate', resource: { type: 'staff', id: 3 } }), (err: any) => err.code === 'REASON_REQUIRED' && err.status === 400)
  await assert.rejects(w.record({ actor: staff() }, { action: 'nope.nope' } as any), (err: any) => err.code === 'AUDIT_INVALID_EVENT' && err.issues[0].code === 'UNKNOWN_ACTION')
  assert.equal(sink.list().length, 1, 'invalid events must never reach the sink')
})

test('writer fails closed: no sink, failing sink, and sink errors never leak raw values', async () => {
  const input = { action: 'staff.create', resource: { type: 'staff', id: 1 } }
  await assert.rejects(F.createAuditWriter({ sink: null }).record({ actor: staff() }, input), (e: any) => e.code === 'AUDIT_UNAVAILABLE' && e.status === 503)
  const t = fake.stripe()
  const boom = { append: async () => { throw new Error('db said ' + t) } }
  await assert.rejects(F.createAuditWriter({ sink: boom }).record({ actor: staff() }, input), (e: any) => {
    assert.equal(e.code, 'AUDIT_WRITE_FAILED'); assert.equal(e.status, 503); assert.ok(!String(e.message + e.stack).includes(t)); assert.equal(e.cause, undefined); return true
  })
})

test('writer refuses a sink that exposes update/delete style operations (structural guard only)', () => {
  for (const m of ['update', 'delete', 'remove', 'clear', 'truncate', 'setEvent', 'put', 'patch', 'overwrite', 'upsert']) {
    const s: any = { append: async () => {}, [m]: () => {} }
    assert.throws(() => F.createAuditWriter({ sink: s }), (e: any) => e.code === 'AUDIT_SINK_NOT_APPEND_ONLY', m)
  }
  class Sub { async append() {} }
  class Bad extends Sub { async deleteAll() {} }
  assert.throws(() => F.createAuditWriter({ sink: new Bad() }))
  assert.throws(() => F.createAuditWriter({ sink: {} as any }))
  assert.doesNotThrow(() => F.createAuditWriter({ sink: new B02.MemoryAuditSink() }))
})

test('foundation does not install anything global: B02 recordAudit still fails closed with no sink', async () => {
  F.createAuditWriter({ sink: new B02.MemoryAuditSink() })
  await assert.rejects(B02.recordAudit(staff(), { category: 'staff', action: 'staff.create' }), (e: any) => e.code === 'AUDIT_UNAVAILABLE')
})

// ---------- CSV (AUD-04) ----------
const rec = (over: Record<string, unknown> = {}) => ok(build({ action: 'staff.create', resource: { type: 'staff', id: 5 }, after: { status: 'active', role: 'orderManager' }, ...over }))
/** Minimal RFC-4180 parser, only used to check the output round-trips. */
function parseCsv(s: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], cur = '', q = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++ } else q = false } else cur += c }
    else if (c === '"') q = true
    else if (c === ',') { row.push(cur); cur = '' }
    else if (c === '\r' && s[i + 1] === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; i++ }
    else cur += c
  }
  assert.equal(cur, ''); assert.equal(q, false)
  return rows
}

test('CSV: formula injection is neutralised including leading whitespace/control/invisible characters', () => {
  const attacks = ['=1+1', '+cmd|x', '-2+3', '@SUM(A1)', '\t=1', '\r=1', '  =1', ' \t @x', '\u200B=1', '\n=1', '\u00A0@x', '\uFEFF=x', '\u2028+1', '\u0001=1', '=HYPERLINK("http://x","y")']
  for (const a of attacks) {
    const cell = F.csvField(a)
    const inner = cell.slice(1, -1).replace(/""/g, '"')
    assert.ok(inner.startsWith("'"), JSON.stringify(a) + ' -> ' + JSON.stringify(inner))
  }
  for (const safe of ['hello', 'a=b', 'x-y', '1+1', "it's", '', 'email@x.org']) assert.ok(!F.csvField(safe).slice(1).startsWith("'"), safe)
  assert.equal(F.csvField(-5), '"-5"')
  assert.equal(F.csvField(null), '""')
})

test('CSV: quoting of quotes, commas, newlines; control chars stripped; CRLF rows; round-trips; no BOM', () => {
  const records = [
    rec({ reason: undefined, before: undefined }),
    ok(build({ action: 'staff.activate', resource: { type: 'staff', id: 6 }, reason: 'He said "yes", then left\nnext line\u0000\u202E', before: { status: 'inactive' }, after: { status: 'active' } })),
  ]
  const csv = F.serializeAuditCsv(records)
  assert.ok(!csv.startsWith('\uFEFF')); assert.ok(csv.endsWith('\r\n')); assert.ok(!/[\u0000\u202E]/.test(csv))
  const rows = parseCsv(csv)
  assert.equal(rows.length, 3)
  assert.ok(rows.every((r) => r.length === rows[0].length))
  assert.equal(rows[0][0], 'id'); assert.equal(rows[0].includes('ip'), false)
  const reasonIdx = rows[0].indexOf('reason')
  assert.equal(rows[2][reasonIdx], 'He said "yes", then left next line')
  assert.equal(JSON.parse(rows[2][rows[0].indexOf('after')]).status, 'active')
  assert.equal(F.serializeAuditCsv([]).trim().split('\r\n').length, 1)
})

test('CSV: a hostile record cannot smuggle a formula or extra rows through any column', () => {
  const hostile = { ...rec(), actor: { id: '=cmd', role: '@x', name: '+1\r\n"=2', permissionVersion: 1, kind: 'staff' }, reason: '=1+1\n=2', correlationId: '-1+1', resource: { type: 'staff', id: '@id' } } as any
  const rows = parseCsv(F.serializeAuditCsv([hostile]))
  assert.equal(rows.length, 2)
  for (const cell of rows[1]) assert.ok(!/^[\s]*[=+\-@]/.test(cell) || cell.startsWith("'") || /^-?\d+$/.test(cell), 'unneutralised: ' + JSON.stringify(cell).slice(0, 40))
})

test('CSV/JSON: optional network columns, record cap, and invalid records fail the whole export', () => {
  const withNet = ok(build({ action: 'auth.login.success', resource: { type: 'staff', id: 7 } }, ctx({ network: { ip: '203.0.113.9', userAgent: '=evil' } })))
  const csv = F.serializeAuditCsv([withNet], { includeNetwork: true })
  const rows = parseCsv(csv)
  assert.equal(rows[1][rows[0].indexOf('ip')], '203.0.113.9'); assert.equal(rows[1][rows[0].indexOf('userAgent')], "'=evil")
  assert.ok(!F.serializeAuditCsv([withNet]).includes('203.0.113.9'))
  assert.throws(() => F.serializeAuditCsv([rec(), rec(), rec()], { maxRecords: 2 }), (e: any) => e.code === 'TOO_MANY_RECORDS')
  for (const bad of [null, {}, { id: 1 }, { ...rec(), at: 'not a date' }, { ...rec(), actor: null }, 'x'])
    assert.throws(() => F.serializeAuditCsv([bad as any]), (e: any) => e.code === 'INVALID_RECORD')
  assert.throws(() => F.serializeAuditJson([bad0()] as any), (e: any) => e.code === 'INVALID_RECORD')
  assert.throws(() => F.serializeAuditCsv('nope' as any), (e: any) => e.code === 'INVALID_INPUT')
  function bad0() { return { id: 'x' } }
})

test('export re-redacts: a record that slipped through unsanitised still does not leak secrets', () => {
  const t = fake.stripe(), p = fake.pwd()
  const dirty = { ...rec(), reason: 'ref ' + t, before: { password: p, nested: [{ apiKey: t }] }, after: { note: fake.jwt() } } as any
  for (const out of [F.serializeAuditCsv([dirty]), F.serializeAuditJson([dirty])]) leaks(out, t, p, fake.jwt())
})

test('JSON: stable shape, parseable, objects for before/after, pretty option, odd characters safe', () => {
  const records = [rec(), ok(build({ action: 'staff.activate', resource: { type: 'staff', id: 6 }, reason: 'line\u2028sep "q"', after: { status: 'active' } }))]
  const text = F.serializeAuditJson(records)
  const j = JSON.parse(text)
  assert.equal(j.format, 'satsuki-audit-export'); assert.equal(j.version, 1); assert.equal(j.count, 2); assert.equal(j.records.length, 2)
  assert.deepEqual(Object.keys(j.records[0]), ['id', 'at', 'correlationId', 'category', 'action', 'outcome', 'actorKind', 'actorId', 'actorRole', 'actorName', 'permissionVersion', 'resourceType', 'resourceId', 'reason', 'before', 'after'])
  assert.equal(j.records[0].after.role, 'orderManager'); assert.equal(j.records[0].before, null)
  assert.ok(!text.includes('\n'))
  assert.ok(F.serializeAuditJson(records, { pretty: true }).includes('\n  '))
  assert.equal(JSON.parse(F.serializeAuditJson([])).count, 0)
})

test('export functions are pure: same input, same output, input records untouched', () => {
  const records = [rec()]
  const snap = JSON.stringify(records)
  assert.equal(F.serializeAuditCsv(records), F.serializeAuditCsv(records))
  assert.equal(F.serializeAuditJson(records), F.serializeAuditJson(records))
  assert.equal(JSON.stringify(records), snap)
})

// ---------- isolation ----------
test('foundation modules import only B02 contract modules, node built-ins and each other (no Payload, db, fs, network)', () => {
  const dir = new URL('../src/lib/rbac/audit-foundation/', import.meta.url)
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts'))
  assert.ok(files.length >= 7)
  for (const f of files) {
    const src = readFileSync(join(dir.pathname, f), 'utf8')
    for (const m of src.matchAll(/from\s+'([^']+)'/g)) assert.match(m[1], /^(node:(crypto|net)|\.\/[a-z]+|\.\.\/(audit|identity|registry))$/, `${f} imports ${m[1]}`)
    assert.ok(!/\b(fetch|XMLHttpRequest|writeFile|createWriteStream|process\.env|localStorage)\b/.test(src.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')), f + ' touches I/O or env')
  }
})

// ---------- drift guard against B03 ----------
test('catalogue contains every audit action that B03 code emits (names only; resource types are a B04B wiring item)', () => {
  const root = new URL('../src/', import.meta.url).pathname
  const files = [...readdirSync(join(root, 'lib/rbac')).filter((f) => f.endsWith('.ts')).map((f) => join(root, 'lib/rbac', f)), join(root, 'collections/Users.ts')]
  const emitted = new Set<string>()
  for (const f of files) for (const line of readFileSync(f, 'utf8').split('\n')) {
    if (!/action\s*[:=]|\baction\b.*\?/.test(line)) continue
    for (const m of line.matchAll(/'((?:staff|auth|security)\.[A-Za-z]+(?:\.[A-Za-z]+)*)'/g)) emitted.add(m[1])
  }
  assert.ok(emitted.size >= 8, 'scan found too few actions: ' + [...emitted].join(', '))
  const missing = [...emitted].filter((a) => !F.DEFAULT_CATALOG.has(a))
  assert.deepEqual(missing, [])
})
