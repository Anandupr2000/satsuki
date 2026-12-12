import type { Payload } from 'payload'
import { atomic, withStockLock } from '../inventory'

/**
 * Run `fn` inside the caller's database transaction when there is one (for example inside a Payload hook, where the
 * operation already holds a transaction and a second one on the same SQLite connection would fail), otherwise inside a
 * new serialized transaction.
 */
export const inTx = <T>(payload: Payload, req: any, fn: (req: any) => Promise<T>): Promise<T> =>
  req && req.transactionID ? fn(req) : atomic(payload, fn)

const pending = new Set<Promise<unknown>>()

/**
 * Runs `fn` after the current operation has finished, so slow or failing side effects (security alert emails) never join
 * or break it. It runs behind the same lock as the stock and token code: on SQLite, two writes at the same moment can
 * fail with SQLITE_BUSY and lose data, so background work must not overlap the transactional work we control.
 */
export const afterOperation = (fn: () => Promise<unknown>) => {
  const job: Promise<unknown> = new Promise<void>((r) => setImmediate(r))
    .then(() => withStockLock(fn))
    .catch(() => undefined)
    .finally(() => { pending.delete(job) })
  pending.add(job)
}

/** Waits for all background work started by `afterOperation` (used by tests and by graceful shutdown). */
export const flushBackground = async () => { while (pending.size) await Promise.all([...pending]) }
