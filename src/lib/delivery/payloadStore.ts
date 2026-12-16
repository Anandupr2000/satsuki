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

    claimDue: (now, limit, leaseMs, token) => serial(async () => {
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
  }
}
