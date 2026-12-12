import type { Payload } from 'payload'
import { atomic } from '../inventory'
import { resolveRole } from './identity'
import type { Role } from './registry'

/**
 * One-time move of existing staff to the five fixed roles. Safe by construction:
 *  - dry run by default (`planStaffRoleMigration` only reads);
 *  - verified administrators only: `admin` -> superAdmin, `finance` -> financeManager. Anything else (no role,
 *    unknown role, duplicate email, an email that is also a shopper) is a CONFLICT: reported, never guessed;
 *  - `applyStaffRoleMigration` refuses to run while any conflict exists, or without confirmation that a verified
 *    backup exists; it runs in one transaction, keeps every id/email/credential, and is idempotent;
 *  - shoppers (customers) and guests are never touched, and no account is created, reset or reactivated.
 */
export type RoleMove = { id: string | number; email: string; from: string; to: Role }
export type RoleConflict = { id?: string | number; email: string; problem: string }
export type RolePlan = { total: number; alreadyMigrated: number; moves: RoleMove[]; conflicts: RoleConflict[] }

const LEGACY_TARGET: Record<string, Role> = { admin: 'superAdmin', finance: 'financeManager' }

export async function planStaffRoleMigration(payload: Payload): Promise<RolePlan> {
  const staff = (await payload.find({ collection: 'users', limit: 1000, depth: 0, pagination: false, overrideAccess: true })).docs as any[]
  const shopperEmails = new Set(
    ((await payload.find({ collection: 'customers', limit: 5000, depth: 0, pagination: false, overrideAccess: true })).docs as any[]).map((c) => String(c.email).toLowerCase()),
  )
  const byEmail = new Map<string, number>()
  for (const u of staff) byEmail.set(String(u.email).toLowerCase(), (byEmail.get(String(u.email).toLowerCase()) ?? 0) + 1)

  const plan: RolePlan = { total: staff.length, alreadyMigrated: 0, moves: [], conflicts: [] }
  for (const u of staff) {
    const email = String(u.email)
    const raw = u.role as unknown
    if ((byEmail.get(email.toLowerCase()) ?? 0) > 1) plan.conflicts.push({ id: u.id, email, problem: 'duplicate staff email' })
    if (shopperEmails.has(email.toLowerCase())) plan.conflicts.push({ id: u.id, email, problem: 'same email also belongs to a shopper account' })
    if (typeof raw === 'string' && LEGACY_TARGET[raw]) plan.moves.push({ id: u.id, email, from: raw, to: LEGACY_TARGET[raw] })
    else if (resolveRole(raw) && !LEGACY_TARGET[String(raw)]) plan.alreadyMigrated++
    else plan.conflicts.push({ id: u.id, email, problem: raw ? `unknown role "${String(raw)}"` : 'no role set (not treated as admin)' })
  }
  // A move that is also in conflict (e.g. duplicate email) is not applied.
  const blocked = new Set(plan.conflicts.map((c) => String(c.id)))
  plan.moves = plan.moves.filter((m) => !blocked.has(String(m.id)))
  return plan
}

export type ApplyResult = { applied: number } | { refused: string; conflicts?: RoleConflict[] }

export async function applyStaffRoleMigration(payload: Payload, opts: { backupVerified: boolean }): Promise<ApplyResult> {
  if (!opts.backupVerified) return { refused: 'A verified backup and isolated restore test must be confirmed first.' }
  const plan = await planStaffRoleMigration(payload)
  if (plan.conflicts.length) return { refused: 'Conflicts must be resolved by the owner before migrating.', conflicts: plan.conflicts }
  let applied = 0
  await atomic(payload, async (req) => {
    for (const m of plan.moves) {
      await payload.update({ collection: 'users', id: m.id, depth: 0, req, overrideAccess: true, context: { staffService: true }, data: { role: m.to, status: 'active' } as any })
      applied++
    }
  })
  return { applied }
}
