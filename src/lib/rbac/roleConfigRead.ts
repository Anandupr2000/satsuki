// Reading the published role configuration. Kept apart from the service so sign-in code can use it without cycles.
import type { Payload } from 'payload'
import type { ResolvedRoleConfig } from './engine'
import { resolveRole } from './identity'
import { DEFAULT_GRANTS, type Role } from './registry'

export const VERSIONS = 'role-config-versions' as any

/** Current = highest published version of the role. No rows = version 0 = the code defaults. No cache, on purpose. */
export async function currentRoleConfig(payload: Payload, role: Role, req?: any): Promise<ResolvedRoleConfig> {
  if (role === 'superAdmin') return { role, version: 0, grants: [] } // fixed in code, never configured
  const row: any = (await payload.find({ collection: VERSIONS, req, depth: 0, limit: 1, sort: '-version', overrideAccess: true, where: { role: { equals: role } } })).docs[0]
  return row ? { role, version: Number(row.version), grants: row.grants as string[] } : { role, version: 0, grants: DEFAULT_GRANTS[role] }
}

export async function roleConfigVersionFor(payload: Payload, rawRole: unknown, req?: any): Promise<number> {
  const role = resolveRole(rawRole)
  return role ? (await currentRoleConfig(payload, role, req)).version : 0
}

/** For trusted server code that loaded a user by ID and needs `can()` to work for them. */
export async function withRoleConfig<T extends { role?: unknown }>(payload: Payload, user: T, req?: any): Promise<T & { roleConfig?: ResolvedRoleConfig }> {
  const role = resolveRole(user.role)
  return role ? { ...user, roleConfig: await currentRoleConfig(payload, role, req) } : user
}
