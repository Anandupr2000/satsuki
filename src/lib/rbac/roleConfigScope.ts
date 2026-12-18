import { AsyncLocalStorage } from 'node:async_hooks'

/** Only the role-config service writes these collections, even against the Local API with overrideAccess. */
const writer = new AsyncLocalStorage<true>()
export const inRoleConfigWrite = (): boolean => writer.getStore() === true
export const runAsRoleConfigWriter = <T>(fn: () => Promise<T>): Promise<T> => writer.run(true, async () => await fn())
