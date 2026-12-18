import { ACTIVE_PERMISSION_IDS, CONFIGURABLE_ROLES, DEFAULT_GRANTS, PERMISSION_BY_ID, type Role } from './registry'
import { staffIdentity, type StaffIdentity } from './identity'

/**
 * The central authorization decision (B02). Everything that asks "may this person do this?" goes through `can()`.
 *
 * Deny by default. Allowed only when ALL hold:
 *  1. the user is an active staff account with a known role (shoppers, visitors, inactive, role-less = denied);
 *  2. the permission ID exists and is ACTIVE (reserved/future/unknown IDs are denied for everyone, Super Admin too);
 *  3. the role holds the grant: Super Admin holds every active permission (fixed, computed from code); the others hold
 *     their configured grants, and a grant outside the role's ceiling or missing a dependency never counts;
 *  4. (when set) the session's permission version is still the published one, so a stale session loses its authority.
 * Record scope, field scope, business state and approvals are layered on top by the caller using `decide()` results
 * (B06+); this module never trusts the UI or a role name found anywhere else.
 */
/** The published configuration of the person's role, attached by the server at authentication (B05). */
export type ResolvedRoleConfig = { role: Role; version: number; grants: readonly string[] }
export type Grants = Partial<Record<Exclude<Role, 'superAdmin'>, readonly string[]>>
export type EngineConfig = {
  /** Published grants per configurable role. Defaults to the approved code defaults until B05 adds the editor. */
  grants?: Grants
  /** The currently published permission version. When set, staff whose session carries a different version are denied. */
  publishedVersion?: number
}

export type Decision = { allowed: true; role: Role } | { allowed: false; reason: DenyReason }
export type DenyReason = 'not-staff' | 'inactive-or-no-role' | 'unknown-permission' | 'reserved-permission' | 'not-granted' | 'stale-permission-version' | 'role-config-unavailable'

/** The effective grants for a role: code for Super Admin, ceiling-and-dependency-checked config for the rest. */
export function effectiveGrants(role: Role, config: EngineConfig = {}): ReadonlySet<string> {
  if (role === 'superAdmin') return new Set(ACTIVE_PERMISSION_IDS)
  const configured = config.grants?.[role] ?? DEFAULT_GRANTS[role]
  const set = new Set<string>()
  for (const id of configured) {
    const def = PERMISSION_BY_ID.get(id)
    if (def && def.status === 'active' && def.ceiling.includes(role)) set.add(id)
  }
  // A grant whose dependency is missing does not count (repeat until stable: a chain loses its whole tail).
  let changed = true
  while (changed) {
    changed = false
    for (const id of [...set]) {
      if ((PERMISSION_BY_ID.get(id)!.requires ?? []).some((r) => !set.has(r))) { set.delete(id); changed = true }
    }
  }
  return set
}

/**
 * Which configuration applies to this person. An explicit `config.grants` wins (reviews and tests). Otherwise a
 * configurable role needs the server-attached published configuration; without it we cannot know what was removed, so deny.
 */
function configFor(user: any, role: Role, config: EngineConfig): EngineConfig | null {
  if (role === 'superAdmin' || config.grants) return config
  const rc: ResolvedRoleConfig | undefined = user?.roleConfig
  return rc && rc.role === role ? { ...config, grants: { [role]: rc.grants } } : null
}

export function decide(user: unknown, permissionId: string, config: EngineConfig = {}): Decision {
  const who: StaffIdentity | null = staffIdentity(user)
  if (!who) return { allowed: false, reason: (user as any)?.collection === 'users' ? 'inactive-or-no-role' : 'not-staff' }
  const def = PERMISSION_BY_ID.get(permissionId)
  if (!def) return { allowed: false, reason: 'unknown-permission' }
  if (def.status !== 'active') return { allowed: false, reason: 'reserved-permission' }
  if (config.publishedVersion !== undefined && who.permissionVersion !== config.publishedVersion) return { allowed: false, reason: 'stale-permission-version' }
  const resolved = configFor(user, who.role, config)
  if (!resolved) return { allowed: false, reason: 'role-config-unavailable' }
  if (!effectiveGrants(who.role, resolved).has(permissionId)) return { allowed: false, reason: 'not-granted' }
  return { allowed: true, role: who.role }
}

export const can = (user: unknown, permissionId: string, config: EngineConfig = {}): boolean => decide(user, permissionId, config).allowed

/** For Payload access functions: true/false. Use `canAny` when several permissions may satisfy the action. */
export const canAny = (user: unknown, ids: readonly string[], config: EngineConfig = {}): boolean => ids.some((id) => can(user, id, config))

/** Throws a generic error (no hint about why) for server code that must stop. */
export function assertCan(user: unknown, permissionId: string, config: EngineConfig = {}): StaffIdentity {
  const d = decide(user, permissionId, config)
  if (!d.allowed) throw Object.assign(new Error('You do not have permission to do that.'), { status: 403, code: 'FORBIDDEN' })
  return staffIdentity(user)!
}

/** Read-only summary for "My permissions": grouped, only active permissions the role actually holds. */
export function permissionSummary(user: unknown, config: EngineConfig = {}) {
  const who = staffIdentity(user)
  if (!who) return null
  const resolved = configFor(user, who.role, config)
  const held = resolved ? effectiveGrants(who.role, resolved) : new Set<string>()
  const groups: Record<string, { id: string; label: string }[]> = {}
  for (const id of held) {
    const d = PERMISSION_BY_ID.get(id)!
    ;(groups[d.group] ||= []).push({ id, label: d.label })
  }
  return { role: who.role, groups }
}

// ---------- Configuration validation (used by the role editor in B05; enforced now so bad config can never load) ----------
export type ConfigProblem = { role: string; id?: string; problem: string }

export function validateGrants(grants: Record<string, readonly string[]>): ConfigProblem[] {
  const problems: ConfigProblem[] = []
  for (const role of Object.keys(grants)) {
    if (role === 'superAdmin') { problems.push({ role, problem: 'Super Admin permissions are fixed and cannot be configured' }); continue }
    if (!(CONFIGURABLE_ROLES as string[]).includes(role)) { problems.push({ role, problem: 'unknown role' }); continue }
    const list = grants[role]
    const set = new Set(list)
    if (set.size !== list.length) problems.push({ role, problem: 'duplicate permission in list' })
    for (const id of set) {
      const d = PERMISSION_BY_ID.get(id)
      if (!d) { problems.push({ role, id, problem: 'unknown permission' }); continue }
      if (d.status !== 'active') problems.push({ role, id, problem: 'reserved permission cannot be granted yet' })
      else if (!d.ceiling.includes(role as Role)) problems.push({ role, id, problem: 'exceeds the ceiling for this role' })
      for (const r of d.requires ?? []) if (!set.has(r)) problems.push({ role, id, problem: `requires ${r}` })
    }
  }
  return problems
}
