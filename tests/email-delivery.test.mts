// T36: shared email delivery core. Run: node --import tsx --test tests/email-delivery.test.mts
// Pure: in-memory store, fake provider, injected clock. No network, no database, no real addresses.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { backoffMs, classify, enqueue, idempotencyKey, processDue, redact, resendRow, schedulerHealth, validRecipient, OutboxError, type Deps, type SendResult } from '../src/lib/delivery/core.ts'
import { memoryOutbox } from './helpers/memoryOutbox.mts'

const mail = { subject: 's', text: 't', html: '<p>t</p>' }
let clock = new Date('2026-12-16T10:00:00Z')
const advance = (ms: number) => { clock = new Date(clock.getTime() + ms) }
const mk = (store: any, send: Deps['send'], extra: Partial<Deps> = {}): Deps => ({ store, render: async () => mail, send, now: () => clock, rng: () => 0.5, ...extra })
const ev = (id = 'o1:shipped') => ({ kind: 'order-status', eventId: id, to: 'a@example.com', ref: { orderId: 1 } })
const OK: SendResult = { ok: true }

test('1 provider acceptance -> accepted, with timestamp, not "delivered"', async () => {
  const s = memoryOutbox(); await enqueue(s, ev())
  const r = await processDue(mk(s, async () => OK))
  assert.equal(r.accepted, 1)
  const row = [...s.rows.values()][0]
  assert.equal(row.state, 'accepted'); assert.ok(row.acceptedAt); assert.equal(row.lockToken, null)
})

test('2/4 permanent provider failure -> failed, never retried', async () => {
  const s = memoryOutbox(); await enqueue(s, ev()); let calls = 0
  const send: Deps['send'] = async () => { calls++; return { ok: false, error: 'mailbox does not exist', failure: 'permanent' } }
  const terminal: string[] = []
  await processDue(mk(s, send, { onTerminal: async (_r, st) => { terminal.push(st) } }))
  advance(24 * 3600_000); await processDue(mk(s, send))
  assert.equal(calls, 1); assert.equal([...s.rows.values()][0].state, 'failed'); assert.deepEqual(terminal, ['failed'])
})

test('3/5 transient failure -> retry_scheduled with backoff, then accepted', async () => {
  const s = memoryOutbox(); await enqueue(s, ev()); let n = 0
  const send: Deps['send'] = async () => (++n < 3 ? { ok: false, error: 'HTTP 503', failure: 'transient' } : OK)
  await processDue(mk(s, send)); let row = [...s.rows.values()][0]
  assert.equal(row.state, 'retry_scheduled'); assert.equal(new Date(row.nextAttemptAt).getTime() - clock.getTime(), 120_000)
  assert.equal((await processDue(mk(s, send))).claimed, 0, 'not due yet: no retry storm')
  advance(120_000); await processDue(mk(s, send)); row = [...s.rows.values()][0]
  assert.equal(new Date(row.nextAttemptAt).getTime() - clock.getTime(), 240_000, 'delay doubles')
  advance(240_000); await processDue(mk(s, send))
  assert.equal([...s.rows.values()][0].state, 'accepted'); assert.equal(n, 3)
})

test('6 retry exhaustion is bounded and reported once', async () => {
  const s = memoryOutbox(); await enqueue(s, { ...ev(), maxAttempts: 3 }); let n = 0; const terminal: string[] = []
  const d = mk(s, async () => { n++; return { ok: false, error: 'HTTP 500', failure: 'transient' } }, { onTerminal: async (_r, st) => { terminal.push(st) } })
  for (let i = 0; i < 10; i++) { await processDue(d); advance(3 * 3600_000) }
  assert.equal(n, 3); assert.equal([...s.rows.values()][0].state, 'exhausted'); assert.deepEqual(terminal, ['exhausted'])
})

test('backoff is capped and jittered within 20%', () => {
  assert.equal(backoffMs(30, undefined, () => 0.5), 2 * 3600_000)
  assert.ok(backoffMs(1, undefined, () => 0) === 96_000 && backoffMs(1, undefined, () => 1) === 144_000)
})

test('7 invalid recipient: recorded as failed once, no provider call', async () => {
  const s = memoryOutbox(); let calls = 0
  await enqueue(s, { ...ev('x'), to: 'not-an-email' }); await enqueue(s, { ...ev('y'), to: 'a@b.co\r\nBcc: x@y.z' })
  await processDue(mk(s, async () => { calls++; return OK }))
  assert.equal(calls, 0); assert.ok([...s.rows.values()].every((r) => r.state === 'failed'))
  assert.equal(validRecipient('ok@example.com'), true); assert.equal(validRecipient(''), false)
})

test('8 duplicate event submission -> one row, one email', async () => {
  const s = memoryOutbox(); let calls = 0
  const a = await enqueue(s, ev()); const b = await enqueue(s, ev()); const c = await enqueue(s, { ...ev(), to: 'A@Example.com ' })
  assert.equal(a.created, true); assert.equal(b.created, false); assert.equal(c.created, false); assert.equal(s.rows.size, 1)
  await processDue(mk(s, async () => { calls++; return OK })); assert.equal(calls, 1)
  assert.notEqual(idempotencyKey('k', 'e1', 'a@x.io'), idempotencyKey('k', 'e2', 'a@x.io'), 'different events stay separate')
  assert.notEqual(idempotencyKey('k', 'e1', 'a@x.io'), idempotencyKey('k', 'e1', 'b@x.io'), 'different recipients stay separate')
})

test('9 concurrent workers never send the same row twice', async () => {
  const s = memoryOutbox(); for (let i = 0; i < 5; i++) await enqueue(s, ev('e' + i)); const sent: string[] = []
  const send: Deps['send'] = async (_to, _m, row) => { sent.push(row.idempotencyKey); await new Promise((r) => setTimeout(r, 5)); return OK }
  await Promise.all([processDue(mk(s, send)), processDue(mk(s, send)), processDue(mk(s, send))])
  assert.equal(sent.length, 5); assert.equal(new Set(sent).size, 5)
})

test('10 accepted, then the local save fails: unknown outcome, recovered once, then stops', async () => {
  const s = memoryOutbox(); await enqueue(s, ev()); let calls = 0; const terminal: string[] = []
  const d = mk(s, async () => { calls++; return OK }, { onTerminal: async (_r, st) => { terminal.push(st) } })
  s.failNextSaves(1); await processDue(d)
  let row = [...s.rows.values()][0]; assert.equal(row.state, 'processing', 'result could not be recorded'); assert.equal(calls, 1)
  assert.equal((await processDue(d)).claimed, 0, 'lease still held: not retried yet')
  advance(6 * 60_000); await processDue(d); row = [...s.rows.values()][0]   // recovered: one bounded re-send
  assert.equal(calls, 2); assert.equal(row.state, 'accepted'); assert.equal(row.possiblySent, true)
  // a second interruption on a fresh row is not sent a third time
  const s2 = memoryOutbox(); await enqueue(s2, ev('z')); let c2 = 0; const d2 = mk(s2, async () => { c2++; return OK }, { onTerminal: async (_r, st) => { terminal.push(st) } })
  s2.failNextSaves(2); await processDue(d2); advance(6 * 60_000); await processDue(d2); advance(6 * 60_000); await processDue(d2)
  assert.equal(c2, 2); assert.equal([...s2.rows.values()][0].state, 'exhausted'); assert.deepEqual(terminal, ['exhausted'])
})

test('11 worker killed mid-send is recovered after the lease, attempts keep counting', async () => {
  const s = memoryOutbox(); await enqueue(s, ev())
  await s.claimDue(clock, 5, 300_000, 'dead-worker')          // claimed, then the process died
  assert.equal((await processDue(mk(s, async () => OK))).claimed, 0)
  advance(301_000); const r = await processDue(mk(s, async () => OK))
  assert.equal(r.accepted, 1); const row = [...s.rows.values()][0]; assert.equal(row.attempts, 2); assert.equal(row.possiblySent, true)
})

test('12 ambiguous provider response is retried at most maxAmbiguous times, slower, and flagged', async () => {
  const s = memoryOutbox(); await enqueue(s, ev()); let calls = 0
  const d = mk(s, async () => { calls++; return { ok: false, error: 'socket timeout', failure: 'ambiguous' } })
  await processDue(d); let row = [...s.rows.values()][0]
  assert.equal(row.state, 'retry_scheduled'); assert.equal(row.possiblySent, true); assert.equal(new Date(row.nextAttemptAt).getTime() - clock.getTime(), 240_000)
  advance(300_000); await processDue(d); row = [...s.rows.values()][0]
  assert.equal(calls, 2); assert.equal(row.state, 'exhausted')
})

test('13 nothing is sent again once accepted', async () => {
  const s = memoryOutbox(); await enqueue(s, ev()); let calls = 0
  await processDue(mk(s, async () => { calls++; return OK })); advance(48 * 3600_000)
  await processDue(mk(s, async () => { calls++; return OK })); await enqueue(s, ev()); await processDue(mk(s, async () => { calls++; return OK }))
  assert.equal(calls, 1)
})

test('lost lease: a stale worker cannot overwrite a newer owner', async () => {
  const s = memoryOutbox(); await enqueue(s, ev())
  const d = mk(s, async (_t, _m, row) => { (s.rows.get(row.id) as any).lockToken = 'someone-else'; return OK })
  const r = await processDue(d); assert.equal(r.lostLease, 1); assert.equal([...s.rows.values()][0].state, 'processing')
})

test('render returning null cancels; render failure is retried, bounded', async () => {
  const s = memoryOutbox(); await enqueue(s, ev('a')); const r = await processDue(mk(s, async () => OK, { render: async () => null }))
  assert.equal(r.cancelled, 1)
  const s2 = memoryOutbox(); await enqueue(s2, { ...ev('b'), maxAttempts: 2 }); let n = 0
  const d = mk(s2, async () => OK, { render: async () => { n++; throw new Error('template broke') } })
  for (let i = 0; i < 5; i++) { await processDue(d); advance(3 * 3600_000) }
  assert.equal(n, 2); assert.equal([...s2.rows.values()][0].state, 'exhausted')
})

test('classification', () => {
  assert.equal(classify({ status: 429 }), 'transient'); assert.equal(classify({ status: 503 }), 'transient')
  assert.equal(classify({ status: 422 }), 'permanent'); assert.equal(classify({ status: 401 }), 'config'); assert.equal(classify({ status: 403 }), 'config')
  assert.equal(classify({ responseCode: 535 }), 'config'); assert.equal(classify({ code: 'EAUTH' }), 'config')
  assert.equal(classify({ responseCode: 421 }), 'transient'); assert.equal(classify({ responseCode: 550 }), 'permanent')
  assert.equal(classify({ code: 'ECONNREFUSED' }), 'transient')
  assert.equal(classify({ code: 'ETIMEDOUT', command: 'CONN' }), 'transient'); assert.equal(classify({ code: 'ETIMEDOUT', command: 'DATA' }), 'ambiguous')
})

test('14 no secrets, tokens or private links survive redaction', () => {
  const dirty = 'fail Bearer abc.DEF-123 key re_AbCdEf123456789 sk_live_abc123 https://shop.example/account/setup?token=SECRET123&x=1 https://shop.example/track/ORD-1?t=zzz ' + 'a'.repeat(64)
  const clean = redact(new Error(dirty))
  for (const bad of ['abc.DEF-123', 're_AbCdEf', 'sk_live_abc123', 'SECRET123', 'zzz', 'a'.repeat(40)]) assert.ok(!clean.includes(bad), bad)
})

test('onTerminal throwing does not break the batch', async () => {
  const s = memoryOutbox(); await enqueue(s, ev('p')); await enqueue(s, ev('q'))
  const r = await processDue(mk(s, async () => ({ ok: false, error: 'bad', failure: 'permanent' }), { onTerminal: async () => { throw new Error('boom') } }))
  assert.equal(r.failed, 2)
})

const CONFIG: SendResult = { ok: false, error: 'Email is not set up yet (Email settings → Provider).', failure: 'config' }
const DAY = 86_400_000

test('H1 misconfiguration holds the email: attempts are not used up, it keeps its place, staff are told once', async () => {
  const s = memoryOutbox(); await enqueue(s, ev()); let calls = 0; const held: string[] = []
  const d = mk(s, async () => { calls++; return CONFIG }, { onHold: async (r) => { held.push(String(r.id)) } })
  for (let i = 0; i < 20; i++) { await processDue(d); advance(16 * 60_000) }   // 20 re-checks over ~5 hours
  const row = [...s.rows.values()][0]
  assert.equal(row.state, 'on_hold'); assert.equal(row.attempts, 0, 'a hold never uses retries'); assert.equal(calls, 20); assert.deepEqual(held, ['1'], 'one notification, not one per re-check')
  assert.ok(row.heldSince); assert.equal(row.lastFailure, 'config')
})
test('H2 once the setup is fixed, held emails go out by themselves, in the same row, once', async () => {
  const s = memoryOutbox(); await enqueue(s, ev('a')); await enqueue(s, ev('b')); let fixed = false; let sent = 0
  const d = mk(s, async () => (fixed ? (sent++, OK) : CONFIG))
  await processDue(d); advance(3 * DAY); await processDue(d); fixed = true; advance(16 * 60_000)
  const r = await processDue(d); assert.equal(r.accepted, 2); assert.equal(sent, 2)
  assert.ok([...s.rows.values()].every((x) => x.state === 'accepted' && x.heldSince === null && x.attempts === 1))
  advance(DAY); await processDue(d); assert.equal(sent, 2)
})
test('H3 a hold is bounded: after 7 days it gives up as exhausted and staff are told', async () => {
  const s = memoryOutbox(); await enqueue(s, ev()); const terminal: string[] = []
  const d = mk(s, async () => CONFIG, { onTerminal: async (_r, st) => { terminal.push(st) } })
  await processDue(d); advance(6 * DAY); await processDue(d); assert.equal([...s.rows.values()][0].state, 'on_hold')
  advance(DAY + 3600_000); await processDue(d)
  assert.equal([...s.rows.values()][0].state, 'exhausted'); assert.deepEqual(terminal, ['exhausted'])
})
test('H4 a real failure after a hold clears the hold and uses normal retries', async () => {
  const s = memoryOutbox(); await enqueue(s, ev()); let mode: 'config' | 'transient' = 'config'
  const d = mk(s, async () => (mode === 'config' ? CONFIG : { ok: false, error: 'HTTP 503', failure: 'transient' }))
  await processDue(d); mode = 'transient'; advance(16 * 60_000); await processDue(d)
  const row = [...s.rows.values()][0]; assert.equal(row.state, 'retry_scheduled'); assert.equal(row.heldSince, null); assert.equal(row.attempts, 1)
})
test('R1 resend: failed, exhausted and held emails can be resent through the same row and the normal pipeline', async () => {
  const s = memoryOutbox(); await enqueue(s, { ...ev('a'), to: 'a@example.com' }); await processDue(mk(s, async () => ({ ok: false, error: 'mailbox full', failure: 'permanent' })))
  const id = [...s.rows.values()][0].id
  assert.deepEqual(await resendRow(s, id, { by: 'admin@shop.test', now: clock }), { id, state: 'pending' })
  let calls = 0; await processDue(mk(s, async () => { calls++; return OK }))
  const row = s.rows.get(id)!; assert.equal(row.state, 'accepted'); assert.equal(calls, 1); assert.equal(row.manualResends, 1); assert.equal(row.lastResendBy, 'admin@shop.test'); assert.equal(s.rows.size, 1, 'no second row')
})
test('R2 resend is refused for accepted, cancelled, in-flight, unknown ids and over the limit', async () => {
  const s = memoryOutbox(); const err = async (p: Promise<unknown>) => { try { await p; return 'ok' } catch (e) { return e instanceof OutboxError ? e.code : 'other' } }
  await enqueue(s, ev('a')); await processDue(mk(s, async () => OK)); const accepted = [...s.rows.values()][0].id
  assert.equal(await err(resendRow(s, accepted, { by: 'x' })), 'NOT_RESENDABLE', 'accepted mail is never resent')
  await enqueue(s, ev('b')); const pending = 2
  assert.equal(await err(resendRow(s, pending, { by: 'x' })), 'NOT_RESENDABLE')
  assert.equal(await err(resendRow(s, 999, { by: 'x' })), 'NOT_FOUND')
  await enqueue(s, { ...ev('c'), to: 'bad' }); assert.equal(await err(resendRow(s, 3, { by: 'x' })), 'INVALID_RECIPIENT')
  await enqueue(s, ev('d')); const d4 = 4; const bad = mk(s, async () => ({ ok: false, error: 'rejected', failure: 'permanent' }))
  for (let i = 0; i < 3; i++) { await processDue(bad); await resendRow(s, d4, { by: 'x' }); await processDue(bad) }
  assert.equal(await err(resendRow(s, d4, { by: 'x' })), 'RESEND_LIMIT')
})
test('R3 resending something that may already have been delivered needs explicit confirmation', async () => {
  const s = memoryOutbox(); await enqueue(s, ev()); s.failNextSaves(2)
  const d = mk(s, async () => OK); await processDue(d); advance(6 * 60_000); await processDue(d); advance(6 * 60_000); await processDue(d)
  const row = [...s.rows.values()][0]; assert.equal(row.state, 'exhausted'); assert.equal(row.possiblySent, true)
  await assert.rejects(resendRow(s, row.id, { by: 'x' }), (e: any) => e.code === 'DUPLICATE_RISK_NOT_CONFIRMED')
  await resendRow(s, row.id, { by: 'x', confirmDuplicateRisk: true }); assert.equal(s.rows.get(row.id)!.state, 'pending')
})
test('S1 scheduler health: untouched overdue rows mean the scheduler is not running', async () => {
  const s = memoryOutbox({ now: () => clock }); await enqueue(s, ev())
  assert.equal((await schedulerHealth(s, new Date(clock.getTime() + 14 * 60_000))).stalled, false, 'under 15 minutes is normal')
  const h = await schedulerHealth(s, new Date(clock.getTime() + 16 * 60_000)); assert.deepEqual(h, { overdue: 1, stalled: true })
  await processDue(mk(s, async () => OK)); assert.equal((await schedulerHealth(s, new Date(clock.getTime() + DAY))).stalled, false, 'accepted mail is never "overdue"')
  const s2 = memoryOutbox({ now: () => clock }); await enqueue(s2, ev()); await s2.claimDue(clock, 5, 300_000, 'dead'); assert.equal((await schedulerHealth(s2, new Date(clock.getTime() + 30 * 60_000))).stalled, true, 'a stuck claim counts too')
})
