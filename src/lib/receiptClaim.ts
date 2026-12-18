import { sql } from '@payloadcms/db-sqlite'
import { withStockLock } from './inventory'

/**
 * R1B. Durable coordination for the order-received email.
 *
 * `orderReceivedEmailAt` still means exactly one thing: the mail provider accepted the receipt. The four
 * `receipt*` order fields only decide WHO may send right now and WHEN to try again.
 *
 * The claim is one conditional UPDATE (compare-and-set), not Payload's update({ where }), which reads first and
 * writes per row and so cannot arbitrate between two processes. It runs against the order table directly, outside any
 * Payload hook, so claiming never triggers afterChange work. SQLite serialises writers, so exactly one caller sees
 * "1 row changed". (On Postgres the same statement works unchanged; use the adapter's own handle there.)
 *
 * Delivery is AT LEAST ONCE. The provider call and the "sent" marker are two separate systems, so a crash or error
 * between them cannot be ruled out: the retry then sends a second email. That is deliberate: a duplicate receipt is
 * harmless, a lost password link is not. Setup codes issued by retries are additive, so the first link keeps working.
 */
export const RECEIPT_LEASE_MS = 2 * 60 * 1000 // how long one send may run before another may take over
export const RECEIPT_FALLBACK_AFTER = 5 // from this attempt on, send the plain receipt without a setup link
export const RECEIPT_HARD_MAX = 8 // stop retrying automatically; staff are flagged
export const RECEIPT_BACKOFF_MS = [60_000, 120_000, 300_000, 900_000, 1_800_000] // after attempt 1..5, then 30 min
export const RECEIPT_RECENT_MS = 3 * 24 * 3600 * 1000 // the sweep only looks at orders paid within this window
export const RECEIPT_UNSTARTED_GRACE_MS = 5 * 60 * 1000 // a paid order nobody has tried yet is picked up after this

const iso = (t: number) => new Date(t).toISOString()
// Adapter-neutral: SQLite's drizzle has `run` (libsql: rowsAffected / better-sqlite: changes), Postgres' has `execute` (rowCount).
const db = (payload: any) => {
  const d = payload.db.drizzle
  return { run: (q: any) => (typeof d.run === 'function' ? d.run(q) : d.execute(q)) }
}
const changed = (res: any) => Number(res?.rowsAffected ?? res?.changes ?? res?.rowCount ?? 0)

/** The SQLite adapter's busy timeout is 0, so a write that meets another writer fails at once. These statements are tiny:
 *  retry them briefly (about 3 s in total) instead of failing a payment event over a momentary lock. */
async function whenFree<T>(work: () => Promise<T>): Promise<T> {
  let last: unknown
  for (let i = 0; i < 30; i++) {
    try {
      return await withStockLock(work) // same in-process queue as the stock transactions: never overlaps one of their open transactions
    } catch (e) {
      last = e
      await new Promise((r) => setTimeout(r, 40 + Math.floor(Math.random() * 60)))
    }
  }
  throw last
}

export const backoffFor = (attempt: number) => RECEIPT_BACKOFF_MS[Math.min(Math.max(attempt, 1), RECEIPT_BACKOFF_MS.length) - 1]

/** Takes the send lease. True for exactly one caller; false when the receipt is already sent or someone else holds a live lease. */
export async function claimReceipt(payload: any, orderId: number | string, now = Date.now()): Promise<boolean> {
  const res = await whenFree(() => db(payload).run(sql`UPDATE orders
    SET receipt_claimed_at = ${iso(now)}, receipt_attempts = COALESCE(receipt_attempts, 0) + 1
    WHERE id = ${orderId} AND order_received_email_at IS NULL
      AND (receipt_claimed_at IS NULL OR receipt_claimed_at < ${iso(now - RECEIPT_LEASE_MS)})`))
  return changed(res) === 1
}

/** Records "the provider accepted it" and frees the lease. Retried briefly; returns false if it could not be saved. */
export async function markReceiptSent(payload: any, orderId: number | string, now = Date.now()): Promise<boolean> {
  try {
    const res = await whenFree(() => db(payload).run(sql`UPDATE orders
      SET order_received_email_at = ${iso(now)}, receipt_claimed_at = NULL, receipt_last_failure = NULL, receipt_next_attempt_at = NULL
      WHERE id = ${orderId} AND order_received_email_at IS NULL`))
    return changed(res) === 1
  } catch {
    return false
  }
}

/** Frees the lease after a failed attempt, stores a short failure code (never an address, link or code) and the next try time. */
export async function releaseReceipt(payload: any, orderId: number | string, failure: string, attempt: number, now = Date.now()): Promise<void> {
  const next = attempt >= RECEIPT_HARD_MAX ? null : iso(now + backoffFor(attempt))
  await whenFree(() => db(payload).run(sql`UPDATE orders
    SET receipt_claimed_at = NULL, receipt_last_failure = ${failure.slice(0, 60)}, receipt_next_attempt_at = ${next}
    WHERE id = ${orderId} AND order_received_email_at IS NULL`))
}

/** Paid orders whose receipt is not confirmed sent and that are due for another try. Small, bounded, newest first. */
export async function dueReceiptOrders(payload: any, now = Date.now()): Promise<number[]> {
  const { docs } = await payload.find({
    collection: 'orders', depth: 0, limit: 200, sort: '-paidAt', pagination: false,
    where: { and: [
      { orderReceivedEmailAt: { exists: false } },
      { customerEmail: { exists: true } },
      { paidAt: { greater_than: iso(now - RECEIPT_RECENT_MS) } },
    ] },
  })
  return (docs as any[]).filter((o) => {
    if (o.status === 'refunded' || !o.paidAt) return false
    const attempts = Number(o.receiptAttempts) || 0
    if (attempts >= RECEIPT_HARD_MAX) return false
    if (o.receiptClaimedAt && new Date(o.receiptClaimedAt).getTime() > now - RECEIPT_LEASE_MS) return false // someone is sending right now
    if (attempts === 0) return new Date(o.paidAt).getTime() < now - RECEIPT_UNSTARTED_GRACE_MS
    return !o.receiptNextAttemptAt || new Date(o.receiptNextAttemptAt).getTime() <= now
  }).map((o) => o.id)
}
