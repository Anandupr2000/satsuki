import { AsyncLocalStorage } from 'node:async_hooks'

/**
 * B04B — who may write to the audit collection. The ONLY way to create a row is `runAsAuditWriter`, which only the audit
 * sink calls. The collection's own hooks refuse every create made outside this scope and every update/delete, for every
 * role and for the Local API with `overrideAccess: true` as well. (A database trigger repeats the rule for UPDATE/DELETE.)
 * The scope is async-local, so it cannot leak into unrelated work, and the store itself is not exported.
 */
// Held on globalThis: the dev bundler can load this file once per bundle (server and ssr chunks). Separate instances would
// mean the sink marks a write on one store while the AuditLog hook checks another, and refuses the sink's own write.
const g = globalThis as typeof globalThis & { __auditGuard?: { writer: AsyncLocalStorage<true>; internalRead: AsyncLocalStorage<true> } }
const { writer, internalRead } = (g.__auditGuard ??= { writer: new AsyncLocalStorage<true>(), internalRead: new AsyncLocalStorage<true>() })

export const inAuditWriteScope = (): boolean => writer.getStore() === true
export const runAsAuditWriter = <T>(fn: () => Promise<T>): Promise<T> => writer.run(true, fn)

/** Reads made by the audit module itself (it applies scope and access logging on its own). */
export const inInternalRead = (): boolean => internalRead.getStore() === true
export const runInternalRead = <T>(fn: () => Promise<T>): Promise<T> => internalRead.run(true, fn)
