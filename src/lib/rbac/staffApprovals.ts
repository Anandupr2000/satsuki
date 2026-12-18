import type { Payload } from 'payload'
import { atomic, lockRows } from '../inventory'
import { notify } from '../notify/core'
import { payloadNotify } from '../notify/payloadStore'
import { recordAudit, requireReason } from './audit'
import { alertSuperAdmins, defaultDeliver, type Deliver } from './alerts'
import { assertCan, can } from './engine'
import { revokeStaffSessions } from './sessions'
import { checkStaffToken, consumeStaffTokenIn, issueStaffToken, revokeStaffTokens } from './staffTokens'
import { swallow } from '../obs/capture'

/**
 * B08 shared approval foundation (request / review / approve / reject / execute / history). Only `staff_email_change` is
 * operational; the table and states are generic so later workflows add a `workflow` value and their own permissions.
 *
 * Rules (instructions.md sections 4 and 9):
 *  - a staff member asks to change THEIR OWN email, with a reason; one open request per person (a new one replaces the old);
 *  - a different Super Admin (staff.manage) reviews it: never the requester or the subject, re-checked on the server at every step;
 *  - a request not reviewed within REVIEW_WINDOW_MS expires; after approval the NEW address must be verified within 24 h
 *    with a single-use link sent to that address; the old address stays the sign-in until then;
 *  - at execution everything is checked again (still approved, not expired, account still active, address still free);
 *  - completing the change revokes the person's sessions and tokens and tells the ORIGINAL address;
 *  - every transition is audited fail-closed (addresses appear only as domains), notifications carry no addresses or links.
 */
export const WORKFLOW = 'staff_email_change' as const
export const REVIEW_WINDOW_MS = 7 * 24 * 3600_000 // not specified by the owner: proposed 7 days, change here
export const VERIFY_WINDOW_MS = 24 * 3600_000
const COL = 'staff-approvals' as any
const MAIL = /^\S+@\S+\.\S+$/
type Id = string | number
const err = (message: string, code: string, status = 400) => Object.assign(new Error(message), { status, code })
const baseUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || 'http://localhost:3000').replace(/\/+$/, '')
const domain = (e: string) => String(e).split('@')[1]?.toLowerCase().slice(0, 100) || ''
const idOf = (v: any): Id => (v && typeof v === 'object' ? v.id : v)
const same = (a: unknown, b: unknown) => a != null && b != null && String(idOf(a)) === String(idOf(b))
const isOpen = (r: any) => r.status === 'pending' || r.status === 'approved'

async function loadUser(payload: Payload, id: Id, req?: any): Promise<any> {
  const u = await payload.findByID({ collection: 'users', id, depth: 0, req, overrideAccess: true }).catch(() => null)
  if (!u) throw err('That staff account was not found.', 'NOT_FOUND', 404)
  return u
}
const activeStaff = (u: any) => u.status !== 'inactive' && u.onboardingState !== 'pending' && !u.mustChangePassword
const emailFree = async (payload: Payload, req: any, email: string, exceptUser?: Id) =>
  (await payload.count({ collection: 'users', req, overrideAccess: true, where: exceptUser != null ? { and: [{ email: { equals: email } }, { id: { not_equals: exceptUser } }] } as any : { email: { equals: email } } })).totalDocs === 0

/** Locks the request row, reads it fresh and settles an overdue one. Everything that changes a request starts here. */
async function lockedRow(payload: Payload, req: any, id: Id, now: number) {
  await lockRows(payload, req, 'staff_approvals', [id])
  const row: any = await payload.findByID({ collection: COL, id, depth: 0, req, overrideAccess: true }).catch(() => null)
  if (!row || row.workflow !== WORKFLOW) throw err('That request was not found.', 'NOT_FOUND', 404)
  return row
}
const closeRow = (payload: Payload, req: any, id: Id, data: Record<string, unknown>) => payload.update({ collection: COL, id, req, depth: 0, overrideAccess: true, data: data as any })
const overdue = (row: any, now: number) => (row.status === 'pending' && new Date(row.expiresAt).getTime() <= now) || (row.status === 'approved' && row.verifyExpiresAt && new Date(row.verifyExpiresAt).getTime() <= now)

/** Marks an overdue open request expired (audited). Returns true when it did. */
async function settleIfOverdue(payload: Payload, req: any, row: any, now: number): Promise<boolean> {
  if (!overdue(row, now)) return false
  const stage = row.status === 'pending' ? 'review' : 'verification'
  await closeRow(payload, req, row.id, { status: 'expired' })
  if (stage === 'verification') await revokeStaffTokens(payload, idOf(row.subject), { purpose: 'staff_email_verify', req })
  await recordAudit(null, { category: 'staff', action: 'staff.emailChange.expire', resource: { type: 'users', id: idOf(row.subject) }, after: { workflow: WORKFLOW, stage } }, { req })
  return true
}

// ---------------------------------------------------------------- request
export async function requestEmailChange(payload: Payload, actor: any, input: { newEmail: unknown; reason: unknown }, opts: { deliver?: Deliver; now?: number } = {}) {
  if (!actor || actor.collection !== 'users' || actor.id == null) throw err('Sign in first.', 'FORBIDDEN', 403)
  const now = opts.now ?? Date.now()
  const newEmail = String(input.newEmail ?? '').trim().toLowerCase()
  if (!MAIL.test(newEmail) || newEmail.length > 200) throw err('Enter a valid email address.', 'BAD_EMAIL')
  const reason = requireReason('staff.emailChange.request', input.reason)!
  const out = await atomic(payload, async (req) => {
    const me = await loadUser(payload, actor.id, req)
    if (!activeStaff(me)) throw err('Your account is not active.', 'FORBIDDEN', 403)
    if (me.isEmergency) throw err('This protected account cannot change its email here.', 'PROTECTED', 403)
    if (String(me.email).toLowerCase() === newEmail) throw err('That is already your email address.', 'SAME_EMAIL')
    if (!(await emailFree(payload, req, newEmail))) throw err('That email address cannot be used.', 'EMAIL_TAKEN', 409) // same answer whoever owns it
    const open = (await payload.find({ collection: COL, req, depth: 0, pagination: false, overrideAccess: true, where: { and: [{ workflow: { equals: WORKFLOW } }, { subject: { equals: me.id } }, { status: { in: ['pending', 'approved'] } }] } as any })).docs as any[]
    for (const o of open) { await lockRows(payload, req, 'staff_approvals', [o.id]); await closeRow(payload, req, o.id, { status: 'cancelled', reviewNote: 'Replaced by a newer request' }) }
    if (open.length) await revokeStaffTokens(payload, me.id, { purpose: 'staff_email_verify', req })
    const row: any = await payload.create({ collection: COL, req, depth: 0, overrideAccess: true, data: { workflow: WORKFLOW, status: 'pending', subject: me.id, requester: me.id, oldEmail: String(me.email).toLowerCase(), newEmail, reason, expiresAt: new Date(now + REVIEW_WINDOW_MS).toISOString() } as any })
    await recordAudit(actor, { category: 'staff', action: 'staff.emailChange.request', reason, resource: { type: 'users', id: me.id }, after: { workflow: WORKFLOW, newDomain: domain(newEmail) } }, { req })
    await notify(payloadNotify(payload), { type: 'approval_requested', dedupeKey: `approval:${row.id}`, meta: { workflow: 'email' } }, { req }, new Date(now))
    return row
  })
  await alertSuperAdmins(payload, { subject: 'A SATSUKI staff approval is waiting', text: 'A staff member asked to change their sign-in email address. Open My Approvals in the admin to review it.', excludeUserId: actor.id, deliver: opts.deliver })
  return { id: out.id, status: 'pending' as const, expiresAt: out.expiresAt }
}

// ---------------------------------------------------------------- review
export async function approveEmailChange(payload: Payload, actor: any, id: Id, input: { note?: unknown } = {}, opts: { deliver?: Deliver; now?: number } = {}) {
  assertCan(actor, 'staff.manage')
  const now = opts.now ?? Date.now()
  const deliver = opts.deliver ?? defaultDeliver(payload)
  let overdueNow = false
  const out = await atomic(payload, async (req) => {
    const row = await lockedRow(payload, req, id, now)
    if (await settleIfOverdue(payload, req, row, now)) { overdueNow = true; return null }
    if (row.status !== 'pending') throw err('This request is no longer waiting for review.', 'NOT_PENDING', 409)
    if (same(row.requester, actor.id) || same(row.subject, actor.id)) throw err('You cannot approve your own request. Another Super Administrator must.', 'SELF_APPROVAL', 403)
    const subject = await loadUser(payload, idOf(row.subject), req)
    if (!activeStaff(subject)) throw err('The account is no longer active, so this request cannot be approved.', 'SUBJECT_INACTIVE', 409)
    if (String(subject.email).toLowerCase() !== String(row.oldEmail)) throw err('The account email changed after this request was made. Ask them to request again.', 'STALE', 409)
    if (!(await emailFree(payload, req, row.newEmail, subject.id))) throw err('That email address is no longer available.', 'EMAIL_TAKEN', 409)
    const verifyExpiresAt = new Date(now + VERIFY_WINDOW_MS).toISOString()
    await closeRow(payload, req, row.id, { status: 'approved', reviewer: actor.id, reviewedAt: new Date(now).toISOString(), reviewNote: typeof input.note === 'string' ? input.note.trim().slice(0, 300) : undefined, verifyExpiresAt })
    const { token } = await issueStaffToken(payload, { purpose: 'staff_email_verify', userId: subject.id, now, req })
    await recordAudit(actor, { category: 'staff', action: 'staff.emailChange.approve', resource: { type: 'users', id: subject.id }, after: { workflow: WORKFLOW, requester: String(idOf(row.requester)) } }, { req })
    return { token, row, subject }
  })
  if (!out) throw err('This request expired.', 'EXPIRED', 410)
  let emailed = false
  try { emailed = await deliver(out.row.newEmail, 'Confirm your new SATSUKI staff email address', `Your request to use this address for your SATSUKI staff sign-in was approved.\nConfirm it within 24 hours:\n${baseUrl()}/staff/verify-email?token=${out.token}\nYour current address stays active until you confirm. If you did not ask for this, ignore this email.`) } catch (e) { swallow('email', 'staffApprovals', 'confirmEmail')(e) }
  return { ok: true as const, emailed }
}

export async function rejectEmailChange(payload: Payload, actor: any, id: Id, input: { note: unknown }, opts: { deliver?: Deliver; now?: number } = {}) {
  assertCan(actor, 'staff.manage')
  const now = opts.now ?? Date.now()
  const note = requireReason('staff.emailChange.reject', input.note)!
  let overdueNow = false
  const row = await atomic(payload, async (req) => {
    const r = await lockedRow(payload, req, id, now)
    if (await settleIfOverdue(payload, req, r, now)) { overdueNow = true; return null }
    if (r.status !== 'pending') throw err('This request is no longer waiting for review.', 'NOT_PENDING', 409)
    if (same(r.requester, actor.id) || same(r.subject, actor.id)) throw err('You cannot review your own request.', 'SELF_APPROVAL', 403)
    await closeRow(payload, req, r.id, { status: 'rejected', reviewer: actor.id, reviewedAt: new Date(now).toISOString(), reviewNote: note })
    await recordAudit(actor, { category: 'staff', action: 'staff.emailChange.reject', reason: note, resource: { type: 'users', id: idOf(r.subject) }, after: { workflow: WORKFLOW, requester: String(idOf(r.requester)) } }, { req })
    return r
  })
  if (!row) throw err('This request expired.', 'EXPIRED', 410)
  const subject = await loadUser(payload, idOf(row.subject)).catch(() => null)
  if (subject) { try { await (opts.deliver ?? defaultDeliver(payload))(subject.email, 'Your SATSUKI email change request was not approved', 'A Super Administrator did not approve your request to change your sign-in email address. Your address has not changed.') } catch (e) { swallow('email', 'staffApprovals', 'rejectedEmail')(e) } }
  return { ok: true as const }
}

/** The requester withdraws their own open request. */
export async function cancelEmailChange(payload: Payload, actor: any, id: Id, opts: { now?: number } = {}) {
  if (!actor || actor.collection !== 'users') throw err('Sign in first.', 'FORBIDDEN', 403)
  const now = opts.now ?? Date.now()
  return atomic(payload, async (req) => {
    const r = await lockedRow(payload, req, id, now)
    if (!same(r.requester, actor.id)) throw err('That request was not found.', 'NOT_FOUND', 404)
    if (!isOpen(r)) throw err('This request is already closed.', 'NOT_OPEN', 409)
    await closeRow(payload, req, r.id, { status: 'cancelled' })
    await revokeStaffTokens(payload, idOf(r.subject), { purpose: 'staff_email_verify', req })
    await recordAudit(actor, { category: 'staff', action: 'staff.emailChange.cancel', resource: { type: 'users', id: idOf(r.subject) }, after: { workflow: WORKFLOW } }, { req })
    return { ok: true as const }
  })
}

/** Scheduler sweep: settles every overdue open request (pending past review time, approved past verification time). */
export async function expireOverdueApprovals(payload: Payload, now = Date.now()): Promise<number> {
  const iso = new Date(now).toISOString()
  const { docs } = await payload.find({ collection: COL, depth: 0, limit: 200, pagination: false, overrideAccess: true, where: { or: [{ and: [{ status: { equals: 'pending' } }, { expiresAt: { less_than_equal: iso } }] }, { and: [{ status: { equals: 'approved' } }, { verifyExpiresAt: { less_than_equal: iso } }] }] } as any })
  let n = 0
  for (const d of docs as any[]) {
    try { n += await atomic(payload, async (req) => ((await settleIfOverdue(payload, req, await lockedRow(payload, req, d.id, now), now)) ? 1 : 0)) } catch { /* the next sweep retries */ }
  }
  return n
}

// ---------------------------------------------------------------- execute (the link in the new inbox)
export async function previewEmailChangeLink(payload: Payload, token: string, now = Date.now()) {
  return (await checkStaffToken(payload, 'staff_email_verify', token, now)) != null
}

export type VerifyOutcome = { ok: true } | { ok: false; reason: 'invalid' | 'failed' }
export async function completeEmailChange(payload: Payload, input: { token: string }, opts: { deliver?: Deliver; now?: number } = {}): Promise<VerifyOutcome> {
  const now = opts.now ?? Date.now()
  let done: { oldEmail: string; userId: Id } | null = null
  try {
    done = await atomic(payload, async (req) => {
      const uid = await checkStaffToken(payload, 'staff_email_verify', input.token, now, req)
      if (uid == null) return null
      const open = (await payload.find({ collection: COL, req, depth: 0, limit: 1, overrideAccess: true, where: { and: [{ workflow: { equals: WORKFLOW } }, { subject: { equals: uid } }, { status: { equals: 'approved' } }] } as any })).docs[0] as any
      if (!open) return null
      const row = await lockedRow(payload, req, open.id, now)
      if (row.status !== 'approved') return null
      if (await settleIfOverdue(payload, req, row, now)) return null
      const subject = await loadUser(payload, uid, req)
      // Revalidate at execution: the person must still be active, the old address unchanged, the new one still free.
      if (!activeStaff(subject) || String(subject.email).toLowerCase() !== String(row.oldEmail) || !(await emailFree(payload, req, row.newEmail, subject.id))) {
        await closeRow(payload, req, row.id, { status: 'failed' })
        await revokeStaffTokens(payload, uid, { purpose: 'staff_email_verify', req })
        return null
      }
      if ((await consumeStaffTokenIn(payload, req, 'staff_email_verify', input.token, now)) == null) return null
      await payload.update({ collection: 'users', id: subject.id, req, depth: 0, overrideAccess: true, context: { staffService: true, approvedEmailChange: true }, data: { email: row.newEmail } as any })
      await closeRow(payload, req, row.id, { status: 'completed', completedAt: new Date(now).toISOString() })
      await revokeStaffSessions(payload, subject.id, { req })
      await revokeStaffTokens(payload, subject.id, { req })
      await recordAudit({ ...subject, collection: 'users' }, { category: 'auth', action: 'staff.emailChange.complete', resource: { type: 'users', id: subject.id }, after: { workflow: WORKFLOW, oldDomain: domain(row.oldEmail), newDomain: domain(row.newEmail) } }, { req })
      return { oldEmail: String(row.oldEmail), userId: subject.id }
    })
  } catch { return { ok: false, reason: 'failed' } }
  if (!done) return { ok: false, reason: 'invalid' }
  try { await (opts.deliver ?? defaultDeliver(payload))(done.oldEmail, 'Your SATSUKI staff email address was changed', 'The sign-in email address on your SATSUKI staff account was changed after approval. You have been signed out everywhere. If this was not you, contact a Super Administrator immediately.') } catch (e) { swallow('email', 'staffApprovals', 'changedEmail')(e) }
  return { ok: true }
}

// ---------------------------------------------------------------- My Approvals (reads)
export type ApprovalView = { id: Id; workflow: string; status: string; requester: Id; requesterName: string; reason?: string; reviewNote?: string; newEmail?: string; requestedAt: string; expiresAt: string; verifyExpiresAt?: string | null; reviewedAt?: string | null; canReview: boolean; canCancel: boolean }
export type Tab = 'review' | 'mine' | 'history'

/** Which approvals this person may see. Super Admins (staff.manage) see everything; everyone else only their own. */
export async function listApprovals(payload: Payload, actor: any, tab: Tab, now = Date.now()): Promise<{ docs: ApprovalView[] }> {
  if (!actor || actor.collection !== 'users') throw err('Sign in first.', 'FORBIDDEN', 403)
  const reviewer = can(actor, 'staff.manage')
  const mine = { requester: { equals: actor.id } }
  let where: any
  if (tab === 'review') { if (!reviewer) return { docs: [] }; where = { and: [{ status: { equals: 'pending' } }, { requester: { not_equals: actor.id } }, { expiresAt: { greater_than: new Date(now).toISOString() } }] } }
  else if (tab === 'mine') where = { and: [mine, { status: { in: ['pending', 'approved'] } }] }
  else where = reviewer ? { status: { not_in: ['pending', 'approved'] } } : { and: [mine, { status: { not_in: ['pending', 'approved'] } }] }
  const { docs } = await payload.find({ collection: COL, depth: 1, limit: 100, sort: '-createdAt', overrideAccess: true, where })
  const rows = (docs as any[]).map((r) => {
    const open = isOpen(r) && !overdue(r, now)
    const own = same(r.requester, actor.id) || same(r.subject, actor.id)
    return {
      id: r.id, workflow: r.workflow, status: overdue(r, now) ? 'expired' : r.status, requester: idOf(r.requester), requesterName: String(r.requester?.name || r.requester?.email || ''),
      reason: r.reason, reviewNote: r.reviewNote,
      newEmail: reviewer || same(r.requester, actor.id) ? r.newEmail : undefined,
      requestedAt: r.createdAt, expiresAt: r.expiresAt, verifyExpiresAt: r.verifyExpiresAt, reviewedAt: r.reviewedAt,
      canReview: reviewer && r.status === 'pending' && open && !own, canCancel: open && same(r.requester, actor.id),
    } satisfies ApprovalView
  })
  return { docs: rows }
}
