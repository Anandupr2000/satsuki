// T36: Payload-backed OutboxStore.
// Deployment limit, stated plainly: `claimDue` serialises claimers with a PROCESS-LOCAL lock plus a read-back of the lease
// token. That is correct for the current single-server SQLite setup (same assumption as `withStockLock`). If the app ever
// runs on more than one instance (the planned Postgres move), replace the claim with one conditional
// `UPDATE ... WHERE id = ? AND (lock_until IS NULL OR lock_until < now) RETURNING *`. Nothing else has to change.
import type { Claimed, NewRow, OutboxStore, Row } from './core'

const SLUG = 'email-outbox'
const g = globalThis as any
let tail: Promise<unknown> = (g.__outboxLock ??= Promise.resolve())
const serial = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = tail.then(fn, fn)
  tail = g.__outboxLock = run.catch(() => undefined)
  return run
}

const toRow = (d: any): Row => ({
  id: d.id, idempotencyKey: d.idempotencyKey, kind: d.kind, to: d.to, ref: d.ref ?? {}, state: d.state,
  attempts: d.attempts ?? 0, maxAttempts: d.maxAttempts ?? 6, ambiguousCount: d.ambiguousCount ?? 0, possiblySent: !!d.possiblySent,
  nextAttemptAt: d.nextAttemptAt, lockToken: d.lockToken ?? null, lockedUntil: d.lockedUntil ?? null, lastAttemptAt: d.lastAttemptAt ?? null,
  acceptedAt: d.acceptedAt ?? null, lastError: d.lastError ?? null, lastFailure: d.lastFailure ?? null,
})

async function claimDuePg(pool: any, now: Date, limit: number, leaseMs: number, token: string): Promise<Claimed[]> {
  const iso = now.toISOString(), until = new Date(now.getTime() + leaseMs).toISOString()
  const r = await pool.query(
    `WITH due AS (
       SELECT id, state AS old_state FROM email_outbox
       WHERE (state IN ('pending','retry_scheduled') AND next_attempt_at <= $3) OR (state = 'processing' AND locked_until < $3)
       ORDER BY next_attempt_at LIMIT $4 FOR UPDATE SKIP LOCKED)
     UPDATE email_outbox e SET state = 'processing', lock_token = $1, locked_until = $2, attempts = COALESCE(e.attempts, 0) + 1,
       ambiguous_count = COALESCE(e.ambiguous_count, 0) + CASE WHEN due.old_state = 'processing' THEN 1 ELSE 0 END, last_attempt_at = $3
     FROM due WHERE e.id = due.id
     RETURNING e.*, (due.old_state = 'processing') AS recovered`, [token, until, iso, limit])
  const iso2 = (v: any) => (v ? new Date(v).toISOString() : null)
  return r.rows.map((d: any) => ({
    id: d.id, idempotencyKey: d.idempotency_key, kind: d.kind, to: d.to, ref: d.ref ?? {}, state: d.state,
    attempts: Number(d.attempts ?? 0), maxAttempts: Number(d.max_attempts ?? 6), ambiguousCount: Number(d.ambiguous_count ?? 0), possiblySent: !!d.possibly_sent,
    nextAttemptAt: iso2(d.next_attempt_at), lockToken: d.lock_token ?? null, lockedUntil: iso2(d.locked_until), lastAttemptAt: iso2(d.last_attempt_at),
    acceptedAt: iso2(d.accepted_at), lastError: d.last_error ?? null, lastFailure: d.last_failure ?? null, recovered: !!d.recovered,
  })) as Claimed[]
}

export function payloadOutbox(payload: any): OutboxStore {
  const findByKey = async (key: string, req?: any) => {
    const r = await payload.find({ collection: SLUG, where: { idempotencyKey: { equals: key } }, limit: 1, depth: 0, pagination: false, ...(req ? { req } : {}) })
    return r.docs[0] ? toRow(r.docs[0]) : null
  }
  return {
    async insertIfAbsent(n: NewRow, ctx?: any) {
      const req = ctx?.req
      const have = await findByKey(n.idempotencyKey, req)
      if (have) return { row: have, created: false }
      try {
        const doc = await payload.create({
          collection: SLUG, depth: 0, ...(req ? { req } : {}),
          data: { idempotencyKey: n.idempotencyKey, kind: n.kind, to: n.to, ref: n.ref, state: n.state ?? 'pending', attempts: 0, maxAttempts: n.maxAttempts ?? 6, nextAttemptAt: n.nextAttemptAt ?? new Date().toISOString(), lastError: n.lastError ?? '' },
        })
        return { row: toRow(doc), created: true }
      } catch (e) {
        // A parallel request created the same key first (unique index). That is the duplicate we wanted to stop.
        const again = await findByKey(n.idempotencyKey)
        if (again) return { row: again, created: false }
        throw e
      }
    },

    // B04C PostgreSQL: one statement claims rows. SKIP LOCKED means two instances never wait for or take the same row.
    claimDue: (now, limit, leaseMs, token) => payload.db?.pool ? claimDuePg(payload.db.pool, now, limit, leaseMs, token) : serial(async () => {
      const iso = now.toISOString()
      const due = await payload.find({
        collection: SLUG, depth: 0, limit, pagination: false, sort: 'nextAttemptAt',
        where: { or: [
          { and: [{ state: { in: ['pending', 'retry_scheduled'] } }, { nextAttemptAt: { less_than_equal: iso } }] },
          { and: [{ state: { equals: 'processing' } }, { lockedUntil: { less_than: iso } }] },
        ] },
      })
      const out: Claimed[] = []
      for (const d of due.docs) {
        const recovered = d.state === 'processing'
        const until = new Date(now.getTime() + leaseMs).toISOString()
        await payload.update({ collection: SLUG, id: d.id, depth: 0, data: { state: 'processing', lockToken: token, lockedUntil: until, attempts: (d.attempts ?? 0) + 1, ambiguousCount: (d.ambiguousCount ?? 0) + (recovered ? 1 : 0), lastAttemptAt: iso } })
        const check = await payload.findByID({ collection: SLUG, id: d.id, depth: 0 })
        if (check.lockToken !== token) continue // another claimer won this row
        out.push({ ...toRow(check), recovered })
      }
      return out
    }),

    async save(id, patch, token) {
      const cur = await payload.findByID({ collection: SLUG, id, depth: 0 }).catch(() => null)
      if (!cur || cur.lockToken !== token) return false
      const data: any = { ...patch }
      if ('lastError' in data && data.lastError == null) data.lastError = ''
      await payload.update({ collection: SLUG, id, data, depth: 0 })
      return true
    },

    async get(id) {
      const d = await payload.findByID({ collection: SLUG, id, depth: 0 }).catch(() => null)
      return d ? toRow(d) : null
    },

    // Same single-server serialisation as claimDue (see header): check the expected state, then write.
    adminUpdate: (id, expect, patch) => serial(async () => {
      const cur = await payload.findByID({ collection: SLUG, id, depth: 0 }).catch(() => null)
      if (!cur || !expect.includes(cur.state)) return false
      const data: any = { ...patch }
      if ('lastError' in data && data.lastError == null) data.lastError = ''
      await payload.update({ collection: SLUG, id, data, depth: 0 })
      return true
    }),

    async overdue(now, thresholdMs) {
      const cutoff = new Date(now.getTime() - thresholdMs).toISOString()
      const r = await payload.count({ collection: SLUG, where: { and: [{ state: { in: ['pending', 'retry_scheduled'] } }, { nextAttemptAt: { less_than: cutoff } }] } })
      return r.totalDocs
    },
  }
}
