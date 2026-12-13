import { AsyncLocalStorage } from 'node:async_hooks'

/**
 * B04B — who may write to the audit collection. The ONLY way to create a row is `runAsAuditWriter`, which only the audit
 * sink calls. The collection's own hooks refuse every create made outside this scope and every update/delete, for every
 * role and for the Local API with `overrideAccess: true` as well. (A database trigger repeats the rule for UPDATE/DELETE.)
 * The scope is async-local, so it cannot leak into unrelated work, and the store itself is not exported.
 */
const writer = new AsyncLocalStorage<true>()
const internalRead = new AsyncLocalStorage<true>()

export const inAuditWriteScope = (): boolean => writer.getStore() === true
export const runAsAuditWriter = <T>(fn: () => Promise<T>): Promise<T> => writer.run(true, fn)

/** Reads made by the audit module itself (it applies scope and access logging on its own). */
export const inInternalRead = (): boolean => internalRead.getStore() === true
export const runInternalRead = <T>(fn: () => Promise<T>): Promise<T> => internalRead.run(true, fn)
