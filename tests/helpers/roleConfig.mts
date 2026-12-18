// B05: a signed-in staff member carries their role's published configuration (attached by the session strategy).
// Tests that build a staff actor by hand attach the version 0 defaults the same way.
import { resolveRole } from '../../src/lib/rbac/identity.ts'
import { DEFAULT_GRANTS } from '../../src/lib/rbac/registry.ts'

export function signedIn<T extends Record<string, any>>(user: T): T & { roleConfig?: unknown } {
  const role = resolveRole(user.role)
  return role && role !== 'superAdmin' ? { ...user, roleConfig: { role, version: 0, grants: DEFAULT_GRANTS[role] } } : user
}
