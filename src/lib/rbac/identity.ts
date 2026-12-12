import { ROLES, type Role } from './registry'

/**
 * Who is acting? Pure functions, no database. Staff and shoppers are separate identities:
 * only a document from the `users` collection can ever be staff.
 *
 * Legacy roles (before RBAC) map one to one: `admin` -> superAdmin, `finance` -> financeManager.
 * A missing, empty or unknown role maps to NOTHING (never to admin): such an account has no authority until
 * a Super Admin assigns a role. This fixes the old "no role = admin" fallback.
 */
const LEGACY: Record<string, Role> = { admin: 'superAdmin', finance: 'financeManager' }

export function resolveRole(raw: unknown): Role | null {
  if (typeof raw !== 'string') return null
  if ((ROLES as readonly string[]).includes(raw)) return raw as Role
  return LEGACY[raw] ?? null
}

/** `status` is absent on accounts that existed before RBAC: they count as active. Only an explicit "inactive" denies. */
export const isInactive = (user: any): boolean => user?.status === 'inactive'

export type StaffIdentity = { id: string | number; role: Role; permissionVersion: number }

/** Returns the staff identity for a request user, or null for visitors, shoppers, inactive or role-less accounts. */
export function staffIdentity(user: any): StaffIdentity | null {
  if (!user || user.collection !== 'users') return null
  if (isInactive(user)) return null
  // Onboarding unfinished, or a temporary/first-use password still has to be replaced: no authority until then.
  if (user.onboardingState === 'pending' || user.mustChangePassword === true) return null
  const role = resolveRole(user.role)
  if (!role) return null
  return { id: user.id, role, permissionVersion: Number(user.permissionVersion ?? 0) }
}

export const isShopper = (user: any): boolean => !!user && user.collection === 'customers'
