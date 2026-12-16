// T36. Shared email delivery core: state machine, retry/backoff, failure classification, idempotency, redaction.
// Pure: no Payload, no provider, no clock or randomness of its own (all injected), so it is testable with an in-memory store.
//
// What this guarantees, and what it does not:
//  - "accepted" means the provider took the message. It is NOT proof of inbox delivery.
//  - Delivery is at-least-once with bounded duplicates, never "exactly once". If the provider accepts a message and the
//    local save then fails (or the worker dies mid-send), the outcome is unknown: the row is flagged `possiblySent` and is
//    re-sent at most `maxAmbiguous` more times, then stops as `exhausted` for a person to check.
import { createHash, randomUUID } from 'node:crypto'

// config = the SETUP is wrong (no provider, missing/rejected credentials, daily limit): not the email's fault, so it is held, not retried to death.
export type Failure = 'transient' | 'permanent' | 'ambiguous' | 'config'
export type OutboxState = 'pending' | 'processing' | 'retry_scheduled' | 'on_hold' | 'accepted' | 'failed' | 'exhausted' | 'cancelled'

export type NewRow = { idempotencyKey: string; kind: string; to: string; ref: Record<string, unknown>; state?: OutboxState; lastError?: string; maxAttempts?: number; nextAttemptAt?: string }
export type Row = {
  id: string | number
  idempotencyKey: string
  kind: string
  to: string
  ref: Record<string, unknown>
  state: OutboxState
  attempts: number
  maxAttempts: number
  ambiguousCount: number
  possiblySent: boolean
  nextAttemptAt: string
  lockToken?: string | null
  lockedUntil?: string | null
  lastAttemptAt?: string | null
  acceptedAt?: string | null
  lastError?: string | null
  lastFailure?: Failure | null
  heldSince?: string | null
  manualResends?: number
  lastResendBy?: string | null
  lastResendAt?: string | null
}
export type Claimed = Row & { recovered: boolean }

/** The only things the core needs from storage. `claimDue` must be atomic (a row goes to one claimer only) and, in the same
 *  write, set the lease, add 1 to `attempts`, and add 1 to `ambiguousCount` when it reclaims an expired `processing` row. */
export interface OutboxStore {
  insertIfAbsent(row: NewRow, ctx?: unknown): Promise<{ row: Row; created: boolean }>
  claimDue(now: Date, limit: number, leaseMs: number, token: string): Promise<Claimed[]>
  /** Saves only while `token` still owns the row. Returns false if the lease was lost. */
  save(id: Row['id'], patch: Partial<Row>, token: string): Promise<boolean>
  get(id: Row['id']): Promise<Row | null>
  /** Staff action: changes a row only while it is still in one of `expect` states. Returns false if it moved meanwhile. */
  adminUpdate(id: Row['id'], expect: OutboxState[], patch: Partial<Row>): Promise<boolean>
  /** Rows that were due more than `thresholdMs` ago and still have not been picked up: the scheduler is not running. */
  overdue(now: Date, thresholdMs: number): Promise<number>
}

export type MailContent = { subject: string; text: string; html: string }
export type SendResult = { ok: true } | { ok: false; error: string; failure: Failure }

export type Config = { maxAttempts: number; maxAmbiguous: number; baseDelayMs: number; maxDelayMs: number; leaseMs: number; batch: number; holdMaxMs: number; holdRecheckMs: number }
export const DEFAULTS: Config = { maxAttempts: 6, maxAmbiguous: 1, baseDelayMs: 2 * 60_000, maxDelayMs: 2 * 3600_000, leaseMs: 5 * 60_000, batch: 25, holdMaxMs: 7 * 86_400_000, holdRecheckMs: 15 * 60_000 }
export const OVERDUE_MS = 15 * 60_000 // due this long ago and still untouched => the scheduler is not running
export const MAX_MANUAL_RESENDS = 3

// ---- idempotency ----
const norm = (s: string) => s.trim().toLowerCase()
export const recipientHash = (to: string) => createHash('sha256').update(norm(to)).digest('hex').slice(0, 16)
/** One key = one business event for one recipient. Same event + same recipient => same key => at most one email. */
export function idempotencyKey(kind: string, eventId: string, to: string) {
  return `${kind}:${eventId}:${recipientHash(to)}`
}

export const validRecipient = (to: unknown): to is string =>
  typeof to === 'string' && to.length <= 254 && /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(to) && !/[\r\n]/.test(to)

// ---- redaction: nothing secret or private may reach a log or a stored error ----
export function redact(input: unknown): string {
  let t = String((input as any)?.message ?? input ?? '')
  t = t.replace(/\s+/g, ' ')
  t = t.replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
  t = t.replace(/\bre_[A-Za-z0-9_]{8,}\b/g, '[redacted]') // Resend keys
  t = t.replace(/\bsk_(?:live|test)_[A-Za-z0-9]+/g, '[redacted]')
  t = t.replace(/([?&](?:token|t|key|secret|sig)=)[^&\s"']+/gi, '$1[redacted]') // private links
  t = t.replace(/\/(?:account\/setup|track|reset|verify)[^\s"']*/gi, '/[private-link]')
  t = t.replace(/\b[A-Fa-f0-9]{32,}\b/g, '[redacted]')
  t = t.replace(/\b[A-Za-z0-9_-]{40,}\b/g, '[redacted]')
  return t.slice(0, 300)
}

// ---- failure classification ----
export type ProviderError = { status?: number; responseCode?: number; code?: string; command?: string; message?: string }
const NET_TRANSIENT = new Set(['ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'ECONNECTION', 'EDNS'])
/** transient: try later. permanent: never retry (bad recipient, rejected). ambiguous: the provider may have accepted it. */
export function classify(e: ProviderError): Failure {
  // Rejected login or key: fixing the setup fixes it, so hold rather than burn retries or fail for good.
  if (e.responseCode === 530 || e.responseCode === 534 || e.responseCode === 535 || (e.responseCode === undefined && (e.status === 401 || e.status === 403))) return 'config'
  if (e.code === 'EAUTH') return 'config'
  const status = e.status ?? e.responseCode
  if (typeof status === 'number') {
    if (status === 429 || status === 408 || status >= 500 && e.responseCode === undefined) return 'transient'
    if (e.responseCode !== undefined) {
      if (status >= 400 && status < 500) return 'transient' // SMTP 4xx = temporary
      if (status >= 500) return 'permanent' // SMTP 5xx (for example 550 no such mailbox)
    }
    if (status >= 400 && status < 500) return 'permanent'
  }
  if (e.code && NET_TRANSIENT.has(e.code)) return 'transient'
  if (e.code === 'ETIMEDOUT' || e.code === 'ESOCKET' || e.code === 'ESOCKETTIMEDOUT') {
    // A timeout while connecting means nothing was sent; during the message itself it may have been accepted.
    return e.command === 'CONN' ? 'transient' : 'ambiguous'
  }
  return 'transient'
}

// ---- retry timing ----
/** Exponential backoff, capped, with up to ±20% jitter (rng injected). `attempt` is the number of attempts made so far (>=1). */
export function backoffMs(attempt: number, cfg: Config = DEFAULTS, rng: () => number = Math.random) {
  const raw = Math.min(cfg.maxDelayMs, cfg.baseDelayMs * 2 ** Math.max(0, attempt - 1))
  return Math.round(raw * (0.8 + rng() * 0.4))
}

// ---- enqueue ----
export async function enqueue(store: OutboxStore, input: { kind: string; eventId: string; to: string; ref: Record<string, unknown>; maxAttempts?: number }, ctx?: unknown, cfg: Config = DEFAULTS) {
  const key = idempotencyKey(input.kind, input.eventId, String(input.to || ''))
  if (!validRecipient(input.to)) {
    // An invalid address is recorded as a permanent failure once (so staff can see it) and never retried.
    return store.insertIfAbsent({ idempotencyKey: key, kind: input.kind, to: String(input.to || '').slice(0, 254), ref: input.ref, state: 'failed', lastError: 'Invalid recipient address.' }, ctx)
  }
  return store.insertIfAbsent({ idempotencyKey: key, kind: input.kind, to: input.to, ref: input.ref, maxAttempts: input.maxAttempts ?? cfg.maxAttempts }, ctx)
}

// ---- processing ----
export type Deps = {
  store: OutboxStore
  /** Builds the email at send time (so secrets and private links are never stored). null = do not send (no longer applies). */
  render: (row: Row) => Promise<MailContent | null>
  send: (to: string, content: MailContent, row: Row) => Promise<SendResult>
  now?: () => Date
  rng?: () => number
  cfg?: Partial<Config>
  /** Called once when a row first goes on hold because the email setup is wrong (T38). Must not throw into the loop. */
  onHold?: (row: Row) => Promise<void>
  /** Called once when a row ends in failed/exhausted, so staff can be told (T38). Must not throw into the loop. */
  onTerminal?: (row: Row, state: 'failed' | 'exhausted') => Promise<void>
  log?: (line: string) => void
}
export type Summary = { claimed: number; accepted: number; retried: number; held: number; failed: number; exhausted: number; cancelled: number; lostLease: number }

export async function processDue(deps: Deps): Promise<Summary> {
  const cfg = { ...DEFAULTS, ...deps.cfg }
  const now = deps.now ?? (() => new Date())
  const log = deps.log ?? (() => {})
  const token = randomUUID()
  const out: Summary = { claimed: 0, accepted: 0, retried: 0, held: 0, failed: 0, exhausted: 0, cancelled: 0, lostLease: 0 }
  const rows = await deps.store.claimDue(now(), cfg.batch, cfg.leaseMs, token)
  out.claimed = rows.length

  const finish = async (row: Claimed, patch: Partial<Row>): Promise<boolean> => {
    try {
      const ok = await deps.store.save(row.id, { ...patch, lockToken: null, lockedUntil: null }, token)
      if (!ok) out.lostLease++
      return ok
    } catch (e) {
      // The send already happened (or was decided) but we could not record it. The row stays `processing` until the lease
      // ends, then it is recovered as an interrupted attempt. This is the unavoidable accept-then-fail-to-save window.
      log(`outbox ${row.id}: could not save result (${redact(e)})`)
      return false
    }
  }
  const terminal = async (row: Row, state: 'failed' | 'exhausted') => {
    try { await deps.onTerminal?.(row, state) } catch (e) { log(`outbox ${row.id}: terminal hook failed (${redact(e)})`) }
  }

  for (const row of rows) {
    // A claimed row whose earlier lease expired was interrupted mid-send: we cannot know whether it went out.
    // The store already counted that interruption in `ambiguousCount` when it claimed the row (persisted before sending),
    // so a database that keeps failing to save cannot cause unbounded re-sends.
    let ambiguous = row.ambiguousCount
    if (row.recovered) {
      if (ambiguous > cfg.maxAmbiguous) {
        const patch = { state: 'exhausted' as const, possiblySent: true, ambiguousCount: ambiguous, lastFailure: 'ambiguous' as const, lastError: 'Interrupted while sending; delivery is unknown. Check the provider log before resending.' }
        if (await finish(row, patch)) { out.exhausted++; await terminal({ ...row, ...patch }, 'exhausted') }
        continue
      }
    }
    let mail: MailContent | null
    try {
      mail = await deps.render(row)
    } catch (e) {
      mail = null
      const err = redact(e)
      if (row.attempts >= row.maxAttempts) {
        const patch = { state: 'exhausted' as const, lastFailure: 'transient' as const, lastError: `Could not build the email: ${err}` }
        if (await finish(row, patch)) { out.exhausted++; await terminal({ ...row, ...patch }, 'exhausted') }
      } else if (await finish(row, { state: 'retry_scheduled', lastFailure: 'transient', lastError: `Could not build the email: ${err}`, nextAttemptAt: new Date(now().getTime() + backoffMs(row.attempts, cfg, deps.rng)).toISOString() })) out.retried++
      continue
    }
    if (mail === null) {
      if (await finish(row, { state: 'cancelled', lastError: 'No longer applies; not sent.' })) out.cancelled++
      continue
    }

    let res: SendResult
    try { res = await deps.send(row.to, mail, row) } catch (e) { res = { ok: false, error: redact(e), failure: 'ambiguous' } }
    const at = now().toISOString()
    const patch0: Partial<Row> = { lastAttemptAt: at, ambiguousCount: ambiguous, possiblySent: row.possiblySent || row.recovered, heldSince: null }

    if (res.ok) {
      if (await finish(row, { ...patch0, state: 'accepted', acceptedAt: at, lastError: null, lastFailure: null })) out.accepted++
      continue
    }
    const error = redact(res.error)
    if (res.failure === 'config') {
      // Wrong setup, not a bad email: wait for the owner to fix it. The attempt does not count, the email keeps its place,
      // and it is re-checked every holdRecheckMs. After holdMaxMs it gives up as exhausted.
      const since = row.heldSince ?? at
      if (now().getTime() - Date.parse(since) > cfg.holdMaxMs) {
        const patch = { ...patch0, state: 'exhausted' as const, heldSince: since, lastFailure: 'config' as const, lastError: error }
        if (await finish(row, patch)) { out.exhausted++; await terminal({ ...row, ...patch } as Row, 'exhausted') }
      } else if (await finish(row, { ...patch0, state: 'on_hold', attempts: Math.max(0, row.attempts - 1), heldSince: since, lastFailure: 'config', lastError: error, nextAttemptAt: new Date(now().getTime() + cfg.holdRecheckMs).toISOString() })) {
        out.held++
        if (!row.heldSince) { try { await deps.onHold?.({ ...row, state: 'on_hold', lastError: error, lastFailure: 'config' } as Row) } catch (e) { log(`outbox ${row.id}: hold hook failed (${redact(e)})`) } }
      }
      continue
    }
    if (res.failure === 'permanent') {
      const patch = { ...patch0, state: 'failed' as const, lastFailure: 'permanent' as const, lastError: error }
      if (await finish(row, patch)) { out.failed++; await terminal({ ...row, ...patch } as Row, 'failed') }
      continue
    }
    if (res.failure === 'ambiguous') { ambiguous += 1; patch0.ambiguousCount = ambiguous; patch0.possiblySent = true }
    const spent = row.attempts >= row.maxAttempts || (res.failure === 'ambiguous' && ambiguous > cfg.maxAmbiguous)
    if (spent) {
      const patch = { ...patch0, state: 'exhausted' as const, lastFailure: res.failure, lastError: error }
      if (await finish(row, patch)) { out.exhausted++; await terminal({ ...row, ...patch } as Row, 'exhausted') }
    } else {
      const delay = backoffMs(row.attempts, cfg, deps.rng) * (res.failure === 'ambiguous' ? 2 : 1)
      if (await finish(row, { ...patch0, state: 'retry_scheduled', lastFailure: res.failure, lastError: error, nextAttemptAt: new Date(now().getTime() + delay).toISOString() })) out.retried++
    }
  }
  return out
}

// ---- staff actions and health ----
export class OutboxError extends Error { constructor(public status: number, public code: string) { super(code) } }

/** Staff resend of a failed, exhausted or held email. Same row, same idempotency key: it can never create a second row.
 *  If an earlier attempt may already have been delivered (`possiblySent`) the caller must pass `confirmDuplicateRisk`. */
export async function resendRow(store: OutboxStore, id: Row['id'], opts: { by: string; confirmDuplicateRisk?: boolean; now?: Date }) {
  const row = await store.get(id)
  if (!row) throw new OutboxError(404, 'NOT_FOUND')
  if (!['failed', 'exhausted', 'on_hold'].includes(row.state)) throw new OutboxError(409, 'NOT_RESENDABLE') // accepted/cancelled/in flight: never
  if (!validRecipient(row.to)) throw new OutboxError(422, 'INVALID_RECIPIENT')
  if ((row.manualResends ?? 0) >= MAX_MANUAL_RESENDS) throw new OutboxError(429, 'RESEND_LIMIT')
  if (row.possiblySent && !opts.confirmDuplicateRisk) throw new OutboxError(409, 'DUPLICATE_RISK_NOT_CONFIRMED')
  const now = (opts.now ?? new Date()).toISOString()
  const ok = await store.adminUpdate(id, ['failed', 'exhausted', 'on_hold'], {
    state: 'pending', attempts: 0, ambiguousCount: 0, heldSince: null, nextAttemptAt: now, lastError: null, lastFailure: null,
    manualResends: (row.manualResends ?? 0) + 1, lastResendBy: opts.by.slice(0, 80), lastResendAt: now,
  })
  if (!ok) throw new OutboxError(409, 'NOT_RESENDABLE')
  return { id, state: 'pending' as const }
}

/** The scheduler normally empties the outbox within minutes. Overdue rows mean it is not running (or CRON_SECRET is unset). */
export async function schedulerHealth(store: OutboxStore, now: Date = new Date()) {
  const overdue = await store.overdue(now, OVERDUE_MS)
  return { overdue, stalled: overdue > 0 }
}
