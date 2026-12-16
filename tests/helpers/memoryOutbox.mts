// In-memory OutboxStore used by the T36/T37 tests. `claimDue` is atomic here (single JS thread), like the real store must be.
import type { Claimed, NewRow, OutboxStore, Row } from '../../src/lib/delivery/core.ts'
export function memoryOutbox(opts: { failSaveTimes?: number; now?: () => Date } = {}) {
  const rows = new Map<string | number, Row>()
  let seq = 1
  let failSave = opts.failSaveTimes ?? 0
  const store: OutboxStore & { rows: Map<string | number, Row>; failNextSaves: (n: number) => void } = {
    rows,
    failNextSaves: (n) => { failSave = n },
    async insertIfAbsent(n: NewRow) {
      for (const r of rows.values()) if (r.idempotencyKey === n.idempotencyKey) return { row: r, created: false }
      const row: Row = { id: seq++, idempotencyKey: n.idempotencyKey, kind: n.kind, to: n.to, ref: n.ref, state: n.state ?? 'pending', attempts: 0, maxAttempts: n.maxAttempts ?? 6, ambiguousCount: 0, possiblySent: false, nextAttemptAt: n.nextAttemptAt ?? (opts.now?.() ?? new Date(0)).toISOString(), lastError: n.lastError ?? null }
      rows.set(row.id, row)
      return { row, created: true }
    },
    async claimDue(now, limit, leaseMs, token) {
      const out: Claimed[] = []
      for (const r of rows.values()) {
        if (out.length >= limit) break
        const due = (r.state === 'pending' || r.state === 'retry_scheduled' || r.state === 'on_hold') && new Date(r.nextAttemptAt) <= now
        const stale = r.state === 'processing' && r.lockedUntil && new Date(r.lockedUntil) < now
        if (!due && !stale) continue
        const recovered = !!stale
        Object.assign(r, { state: 'processing', lockToken: token, lockedUntil: new Date(now.getTime() + leaseMs).toISOString(), attempts: r.attempts + 1, ambiguousCount: r.ambiguousCount + (recovered ? 1 : 0), lastAttemptAt: now.toISOString() })
        out.push({ ...r, recovered })
      }
      return out
    },
    async get(id) { return rows.get(id) ?? null },
    async adminUpdate(id, expect, patch) { const r = rows.get(id); if (!r || !expect.includes(r.state)) return false; Object.assign(r, patch, { lockToken: null, lockedUntil: null }); return true },
    async overdue(now, ms) { return [...rows.values()].filter((r) => (['pending', 'retry_scheduled', 'on_hold'].includes(r.state) && now.getTime() - new Date(r.nextAttemptAt).getTime() > ms) || (r.state === 'processing' && r.lockedUntil && now.getTime() - new Date(r.lockedUntil).getTime() > ms)).length },
    async save(id, patch, token) {
      if (failSave > 0) { failSave--; throw new Error('db unavailable') }
      const r = rows.get(id)
      if (!r || r.lockToken !== token) return false
      Object.assign(r, patch)
      return true
    },
  }
  return store
}
