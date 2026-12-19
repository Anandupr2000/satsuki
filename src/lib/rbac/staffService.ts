import { randomBytes } from 'node:crypto'
import type { Payload } from 'payload'
import { atomic, lockRows } from '../inventory'
import { hashSetupToken } from '../orderToken'
import { recordAudit, requireReason, tryAudit } from './audit'
import { alertSuperAdmins, defaultDeliver, type Deliver } from './alerts'
import { inviteHtml, resetHtml } from './staffMail'
import { assertCan } from './engine'
import { resolveRole } from './identity'
import { checkPassword } from './passwordPolicy'
import { ROLES, type Role } from './registry'
import { rateLimit } from './loginThrottle'
import { revokeStaffSessions } from './sessions'
import { checkStaffToken, consumeStaffTokenIn, issueStaffToken, revokeStaffTokens } from './staffTokens'
import { captureError, swallow } from '../obs/capture'

/**
 * Staff lifecycle (B03). Every change to who staff are, what role they hold, whether they are active, and their
 * credentials goes through here; the Users collection refuses these changes from any other path (see Users.ts).
 *
 * Rules enforced here (instructions section 4):
 *  - only a Super Admin (staff.manage / staff.role.assign / staff.activate), never for oneself where that would remove authority;
 *  - invitation or temporary password, both valid 24 h, single use, older ones cancelled; a temporary password must be
 *    changed before any access; the account becomes active only when onboarding is complete;
 *  - activation changes and role changes need a reason, are audited FAIL-CLOSED (no audit store yet = they are refused,
 *    which is the required gate until B04), revoke the person's sessions, and never delete anything;
 *  - the last active Super Admin can never be removed (check and change in one transaction), the emergency account is protected;
 *  - appointing a Super Admin needs explicit confirmation;
 *  - password resets: 30 min, single use, only for active, onboarded accounts (an inactive account is never reactivated by a
 *    reset), generic answers, rate limited; all sessions are revoked when a password changes;
 *  - email change is NOT available (gated until B08's approval workflow).
 */
const SVC = { staffService: true } as const
type Id = string | number
export type Mode = 'invite' | 'temporary'
const err = (message: string, code: string, status = 400) => Object.assign(new Error(message), { status, code })

const baseUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || 'http://localhost:3000').replace(/\/+$/, '')
const MAIL = /^\S+@\S+\.\S+$/
const generated = { staffService: true, generatedSecret: true } as const
const tempPassword = () => { const b = randomBytes(24).toString('base64url'); return `${b.slice(0, 16)}Aa1!${b.slice(16)}` } // meets the policy by construction
const fingerprint = (pw: string) => hashSetupToken('staff-temp-password', pw)

async function load(payload: Payload, id: Id, req?: any): Promise<any> {
  const u = await payload.findByID({ collection: 'users', id, depth: 0, req, overrideAccess: true }).catch(() => null)
  if (!u) throw err('That staff account was not found.', 'NOT_FOUND', 404)
  return u
}
const isSuper = (u: any) => resolveRole(u.role) === 'superAdmin'
const isActiveComplete = (u: any) => u.status !== 'inactive' && u.onboardingState !== 'pending' && !u.mustChangePassword

/** Active, onboarded Super Admins other than `exceptId`. A change that would leave zero is refused. */
async function otherActiveSuperAdmins(payload: Payload, req: any, exceptId: Id): Promise<number> {
  // B04C: "at least one active Super Admin" is a check-then-change across several rows. Lock every Super Admin row first
  // (in id order), so two simultaneous demotions/deactivations serialise in the database and the second sees the first.
  const supers = await payload.find({ collection: 'users', req, overrideAccess: true, depth: 0, pagination: false, select: { id: true } as any, where: { or: [{ role: { equals: 'superAdmin' } }, { role: { equals: 'admin' } }] } as any })
  await lockRows(payload, req, 'users', supers.docs.map((d: any) => d.id))
  const r = await payload.count({
    collection: 'users', req, overrideAccess: true,
    where: { and: [
      { id: { not_equals: exceptId } },
      { status: { not_equals: 'inactive' } },
      { onboardingState: { not_equals: 'pending' } },
      { or: [{ role: { equals: 'superAdmin' } }, { role: { equals: 'admin' } }] },
    ] } as any,
  })
  return r.totalDocs
}

// ---------------------------------------------------------------- create / invite
export type InviteInput = { email: string; name: string; role: Role; mode: Mode; phone?: string; designation?: string; confirmSuperAdmin?: boolean }
export type InviteResult = { userId: Id; mode: Mode; emailed: boolean; temporaryPassword?: string }

export async function createStaff(payload: Payload, actor: any, input: InviteInput, opts: { deliver?: Deliver } = {}): Promise<InviteResult> {
  assertCan(actor, 'staff.manage')
  const email = String(input.email || '').trim().toLowerCase()
  if (!MAIL.test(email)) throw err('Enter a valid email address.', 'BAD_EMAIL')
  if (!String(input.name || '').trim()) throw err('Name is required.', 'NAME_REQUIRED')
  if (!(ROLES as readonly string[]).includes(input.role)) throw err('Choose one of the five roles.', 'BAD_ROLE')
  if (input.mode !== 'invite' && input.mode !== 'temporary') throw err('Choose invitation or temporary password.', 'BAD_MODE')
  assertCan(actor, 'staff.role.assign')
  if (input.role === 'superAdmin' && input.confirmSuperAdmin !== true) throw err('Appointing a Super Administrator needs explicit confirmation.', 'CONFIRM_REQUIRED')

  const temp = input.mode === 'temporary' ? tempPassword() : null
  const now = Date.now()
  const out = await atomic(payload, async (req) => {
    const exists = await payload.count({ collection: 'users', req, overrideAccess: true, where: { email: { equals: email } } })
    if (exists.totalDocs) throw err('A staff account with that email already exists.', 'DUPLICATE')
    const user: any = await payload.create({
      collection: 'users', req, depth: 0, overrideAccess: true, context: generated,
      data: {
        email, name: input.name.trim(), role: input.role, phone: input.phone, designation: input.designation,
        password: temp ?? randomBytes(32).toString('base64url'), // an invitation has no usable password until it is accepted
        status: 'inactive', onboardingState: 'pending', mustChangePassword: temp !== null,
        tempPasswordExpiresAt: temp ? new Date(now + 24 * 3600_000).toISOString() : null,
        tempPasswordFingerprint: temp ? fingerprint(temp) : null,
        createdBy: actor.id, roleHistory: [{ role: input.role, at: new Date(now).toISOString(), by: String(actor.id), reason: 'Account created' }],
      } as any,
    })
    let token: string | null = null
    if (!temp) token = (await issueStaffToken(payload, { purpose: 'staff_invite', userId: user.id, req })).token
    // Fail closed: no audit store, no new staff.
    await recordAudit(actor, { category: 'staff', action: input.role === 'superAdmin' ? 'staff.superAdmin.appoint' : 'staff.create', resource: { type: 'users', id: user.id }, reason: input.role === 'superAdmin' ? 'Super Administrator appointment confirmed' : undefined, after: { email, role: input.role, mode: input.mode } }, { req })
    return { user, token }
  })
  let emailed = false
  if (out.token) emailed = await sendInvite(payload, email, out.token, opts.deliver, input.role)
  return { userId: out.user.id, mode: input.mode, emailed, ...(temp ? { temporaryPassword: temp } : {}) }
}

async function sendInvite(payload: Payload, to: string, token: string, deliver?: Deliver, role?: string) {
  const d = deliver ?? defaultDeliver(payload)
  const url = `${baseUrl()}/staff/accept?token=${token}`
  try { return await d(to, 'Your SATSUKI staff invitation', `You have been invited to the SATSUKI admin.\nChoose your password within 24 hours:\n${url}\nIf you were not expecting this, ignore this email.`, inviteHtml(url, { role })) } catch { return false }
}

/** Replaces an unused invitation or temporary password with a fresh one (old ones stop working at once). */
export async function reissueOnboarding(payload: Payload, actor: any, userId: Id, opts: { deliver?: Deliver } = {}): Promise<InviteResult> {
  assertCan(actor, 'staff.manage')
  const now = Date.now()
  const result = await atomic(payload, async (req) => {
    const u = await load(payload, userId, req)
    if (u.onboardingState !== 'pending') throw err('This person has already finished setting up.', 'NOT_PENDING')
    await revokeStaffTokens(payload, userId, { req })
    let temp: string | null = null; let token: string | null = null
    if (u.mustChangePassword) {
      temp = tempPassword()
      await payload.update({ collection: 'users', id: userId, req, depth: 0, overrideAccess: true, context: generated, data: { password: temp, tempPasswordExpiresAt: new Date(now + 24 * 3600_000).toISOString(), tempPasswordFingerprint: fingerprint(temp) } as any })
    } else token = (await issueStaffToken(payload, { purpose: 'staff_invite', userId, req })).token
    await recordAudit(actor, { category: 'staff', action: 'staff.credentials.change', reason: 'Onboarding credential replaced', resource: { type: 'users', id: userId } }, { req })
    return { u, temp, token }
  })
  let emailed = false
  if (result.token) emailed = await sendInvite(payload, result.u.email, result.token, opts.deliver, result.u.role)
  return { userId, mode: result.temp ? 'temporary' : 'invite', emailed, ...(result.temp ? { temporaryPassword: result.temp } : {}) }
}

// ---------------------------------------------------------------- onboarding
export type Outcome = { ok: true; userId?: Id } | { ok: false; reason: 'invalid' | 'weak' | 'failed'; problems?: string[] }

export async function acceptInvitation(payload: Payload, input: { token: string; password: string; name?: string }): Promise<Outcome> {
  let result: Outcome
  try {
    result = await atomic(payload, async (req) => {
      const uid = await checkStaffToken(payload, 'staff_invite', input.token, Date.now(), req)
      if (uid == null) return { ok: false as const, reason: 'invalid' as const }
      const u = await load(payload, uid, req).catch(() => null)
      if (!u || u.onboardingState !== 'pending' || u.mustChangePassword) return { ok: false as const, reason: 'invalid' as const }
      const pol = await checkPassword(input.password, { email: u.email, name: input.name || u.name })
      if (!pol.ok) return { ok: false as const, reason: 'weak' as const, problems: pol.problems }
      if ((await consumeStaffTokenIn(payload, req, 'staff_invite', input.token)) == null) return { ok: false as const, reason: 'invalid' as const }
      await payload.update({ collection: 'users', id: uid, req, depth: 0, overrideAccess: true, context: SVC, data: { password: input.password, status: 'active', onboardingState: 'complete', mustChangePassword: false, ...(input.name?.trim() ? { name: input.name.trim() } : {}) } as any })
      await revokeStaffTokens(payload, uid, { req })
      return { ok: true as const, userId: uid }
    })
  } catch { return { ok: false, reason: 'failed' } }
  if (result.ok) await tryAudit({ id: result.userId, collection: 'users', role: 'x' }, { category: 'auth', action: 'staff.onboarding.complete', resource: { type: 'users', id: result.userId! } })
  return result
}

/** The person signed in with a temporary password and now chooses their own. Needs an authenticated request user. */
export async function completeTemporaryPassword(payload: Payload, user: any, newPassword: string): Promise<Outcome> {
  if (!user || user.collection !== 'users') return { ok: false, reason: 'invalid' }
  try {
    const res = await atomic(payload, async (req): Promise<Outcome> => {
      const u = await load(payload, user.id, req)
      if (!u.mustChangePassword || (u.tempPasswordExpiresAt && new Date(u.tempPasswordExpiresAt).getTime() <= Date.now())) return { ok: false, reason: 'invalid' }
      const pol = await checkPassword(newPassword, { email: u.email, name: u.name })
      if (!pol.ok) return { ok: false, reason: 'weak', problems: pol.problems }
      if (u.tempPasswordFingerprint && fingerprint(newPassword) === u.tempPasswordFingerprint) return { ok: false, reason: 'weak', problems: ['Choose a different password from the temporary one.'] }
      await payload.update({ collection: 'users', id: u.id, req, depth: 0, overrideAccess: true, context: SVC, data: { password: newPassword, status: 'active', onboardingState: 'complete', mustChangePassword: false, tempPasswordExpiresAt: null, tempPasswordFingerprint: null } as any })
      await revokeStaffSessions(payload, u.id, { req }) // a fresh sign-in with the new password is required
      await revokeStaffTokens(payload, u.id, { req })
      return { ok: true, userId: u.id }
    })
    if (res.ok) await tryAudit(user, { category: 'auth', action: 'staff.onboarding.complete', resource: { type: 'users', id: user.id } })
    return res
  } catch { return { ok: false, reason: 'failed' } }
}

// ---------------------------------------------------------------- password reset
/** Always answers the same. Only an active, onboarded account receives a link. */
export async function requestPasswordReset(payload: Payload, input: { email: string; ip?: string }, opts: { deliver?: Deliver } = {}): Promise<{ ok: true }> {
  const email = String(input.email || '').trim().toLowerCase()
  const okEmail = await rateLimit(payload, { kind: 'reset-email', value: email, max: 5, windowMs: 3600_000 })
  const okIp = await rateLimit(payload, { kind: 'reset-ip', value: input.ip || 'unknown', max: 20, windowMs: 3600_000 })
  // The caller always gets the same answer (no account enumeration), so every early exit is recorded here instead: no address, only the reason.
  const skip = (message: string, severity: 'info' | 'warning' = 'info') => { captureError({ category: 'auth', severity, module: 'staffService', operation: 'requestPasswordReset', message }); return { ok: true as const } }
  if (!MAIL.test(email)) return skip('Password reset skipped: not a valid email address')
  if (!okEmail) return skip('Password reset skipped: rate limit reached for this email', 'warning')
  if (!okIp) return skip('Password reset skipped: rate limit reached for this IP', 'warning')
  const u: any = (await payload.find({ collection: 'users', depth: 0, limit: 1, overrideAccess: true, where: { email: { equals: email } } })).docs[0]
  if (!u) return skip('Password reset skipped: no staff account with that email')
  if (!isActiveComplete(u)) return skip('Password reset skipped: account is inactive, not onboarded, or must change password')
  const { token } = await issueStaffToken(payload, { purpose: 'staff_reset', userId: u.id })
  const d = opts.deliver ?? defaultDeliver(payload)
  const url = `${baseUrl()}/staff/reset?token=${token}`
  try { if (!(await d(u.email, 'Reset your SATSUKI staff password', `Use this link within 30 minutes to choose a new password:\n${url}\nIf you did not ask for this, ignore this email; your password has not changed.`, resetHtml(url, 'We received a request to choose a new password for your staff account. Use the button below within 30 minutes.')))) skip('Password reset email was not sent: the mail provider refused or failed', 'warning') } catch (e) { swallow('email', 'staffService', 'resetEmail')(e) }
  return { ok: true }
}

export async function completePasswordReset(payload: Payload, input: { token: string; password: string }): Promise<Outcome> {
  let result: Outcome
  try {
    result = await atomic(payload, async (req) => {
      const uid = await checkStaffToken(payload, 'staff_reset', input.token, Date.now(), req)
      if (uid == null) return { ok: false as const, reason: 'invalid' as const }
      const u = await load(payload, uid, req).catch(() => null)
      // A reset never reactivates an inactive account or finishes onboarding.
      if (!u || !isActiveComplete(u)) return { ok: false as const, reason: 'invalid' as const }
      const pol = await checkPassword(input.password, { email: u.email, name: u.name })
      if (!pol.ok) return { ok: false as const, reason: 'weak' as const, problems: pol.problems }
      if ((await consumeStaffTokenIn(payload, req, 'staff_reset', input.token)) == null) return { ok: false as const, reason: 'invalid' as const }
      await payload.update({ collection: 'users', id: uid, req, depth: 0, overrideAccess: true, context: SVC, data: { password: input.password } as any })
      await revokeStaffSessions(payload, uid, { req })
      await revokeStaffTokens(payload, uid, { req })
      return { ok: true as const, userId: uid }
    })
  } catch { return { ok: false, reason: 'failed' } }
  if (result.ok) await tryAudit({ id: result.userId, collection: 'users', role: 'x' }, { category: 'auth', action: 'staff.password.reset', resource: { type: 'users', id: result.userId! } })
  return result
}

/** A Super Admin sends someone a reset link (never sets their password). Audited fail-closed with a reason. */
export async function adminTriggerReset(payload: Payload, actor: any, userId: Id, reason: unknown, opts: { deliver?: Deliver } = {}) {
  assertCan(actor, 'staff.manage')
  const why = requireReason('staff.resetPassword.admin', reason)
  if (String(actor.id) === String(userId)) throw err('Use the "forgot password" page for your own account.', 'SELF')
  const { token, u } = await atomic(payload, async (req) => {
    const u = await load(payload, userId, req)
    if (!isActiveComplete(u)) throw err('Only active, set-up accounts can be sent a reset link.', 'NOT_ELIGIBLE')
    const { token } = await issueStaffToken(payload, { purpose: 'staff_reset', userId, req })
    await recordAudit(actor, { category: 'staff', action: 'staff.resetPassword.admin', reason: why, resource: { type: 'users', id: userId } }, { req })
    return { token, u }
  })
  const d = opts.deliver ?? defaultDeliver(payload)
  let emailed = false
  const url = `${baseUrl()}/staff/reset?token=${token}`
  try { emailed = await d(u.email, 'Reset your SATSUKI staff password', `A Super Administrator sent you a link. Use it within 30 minutes to choose a new password:\n${url}`, resetHtml(url, 'A Super Administrator sent you this link. Use it within 30 minutes to choose a new password.')) } catch (e) { swallow('email', 'staffService', 'adminResetEmail')(e) }
  return { ok: true as const, emailed }
}

// ---------------------------------------------------------------- activation and roles
export async function setStaffStatus(payload: Payload, actor: any, input: { userId: Id; status: 'active' | 'inactive'; reason: unknown }) {
  assertCan(actor, 'staff.activate')
  const action = input.status === 'active' ? 'staff.activate' : 'staff.deactivate'
  const reason = requireReason(action, input.reason)
  if (String(actor.id) === String(input.userId)) throw err('You cannot change your own status.', 'SELF', 403)
  return atomic(payload, async (req) => {
    const u = await load(payload, input.userId, req)
    if (u.isEmergency) throw err('This protected account cannot be deactivated.', 'PROTECTED', 403)
    const current = u.status === 'inactive' ? 'inactive' : 'active'
    if (current === input.status) return { ok: true as const, changed: false }
    if (input.status === 'inactive') {
      if (isSuper(u) && u.onboardingState !== 'pending' && (await otherActiveSuperAdmins(payload, req, u.id)) === 0) throw err('There must always be at least one active Super Administrator.', 'LAST_SUPER_ADMIN', 409)
    } else if (u.onboardingState === 'pending') throw err('This person has not finished setting up. Resend their invitation instead.', 'ONBOARDING_PENDING', 409)
    await payload.update({ collection: 'users', id: u.id, req, depth: 0, overrideAccess: true, context: SVC, data: { status: input.status } as any })
    await revokeStaffSessions(payload, u.id, { req }) // deactivation ends sessions; reactivation requires a fresh sign-in
    await revokeStaffTokens(payload, u.id, { req })
    await recordAudit(actor, { category: 'staff', action, reason, resource: { type: 'users', id: u.id }, before: { status: current }, after: { status: input.status } }, { req })
    return { ok: true as const, changed: true }
  })
}

export async function assignStaffRole(payload: Payload, actor: any, input: { userId: Id; role: Role; reason: unknown; confirmSuperAdmin?: boolean }) {
  assertCan(actor, 'staff.role.assign')
  if (!(ROLES as readonly string[]).includes(input.role)) throw err('Choose one of the five roles.', 'BAD_ROLE')
  const reason = requireReason('staff.role.assign', input.reason)
  if (String(actor.id) === String(input.userId)) throw err('You cannot change your own role.', 'SELF', 403)
  if (input.role === 'superAdmin' && input.confirmSuperAdmin !== true) throw err('Appointing a Super Administrator needs explicit confirmation.', 'CONFIRM_REQUIRED')
  return atomic(payload, async (req) => {
    const u = await load(payload, input.userId, req)
    if (u.isEmergency) throw err('This protected account keeps the Super Administrator role.', 'PROTECTED', 403)
    const before = resolveRole(u.role)
    if (before === input.role) return { ok: true as const, changed: false }
    if (before === 'superAdmin' && u.onboardingState !== 'pending' && u.status !== 'inactive' && (await otherActiveSuperAdmins(payload, req, u.id)) === 0) throw err('There must always be at least one active Super Administrator.', 'LAST_SUPER_ADMIN', 409)
    const history = Array.isArray(u.roleHistory) ? u.roleHistory : []
    await payload.update({ collection: 'users', id: u.id, req, depth: 0, overrideAccess: true, context: SVC, data: {
      role: input.role, permissionVersion: Number(u.permissionVersion ?? 0) + 1,
      roleHistory: [...history, { role: input.role, at: new Date().toISOString(), by: String(actor.id), reason }],
    } as any })
    await revokeStaffSessions(payload, u.id, { req })
    await recordAudit(actor, { category: 'staff', action: input.role === 'superAdmin' ? 'staff.superAdmin.appoint' : 'staff.role.assign', reason, resource: { type: 'users', id: u.id }, before: { role: before }, after: { role: input.role } }, { req })
    return { ok: true as const, changed: true }
  })
}

/** Revokes the permission-derived authority of everyone after a role configuration is published (used by B05). */
export async function revokeAllStaffSessions(payload: Payload) {
  const { docs } = await payload.find({ collection: 'users', depth: 0, limit: 1000, pagination: false, overrideAccess: true })
  for (const u of docs as any[]) await revokeStaffSessions(payload, u.id)
}

export { alertSuperAdmins }
