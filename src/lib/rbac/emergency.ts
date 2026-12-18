import { randomBytes } from 'node:crypto'
import { swallow } from '../obs/capture'
import type { Payload } from 'payload'
import { atomic } from '../inventory'
import { defaultDeliver, type Deliver } from './alerts'
import { inviteHtml } from './staffMail'
import { assertCan } from './engine'
import { recordAudit } from './audit'
import { staffIdentity } from './identity'
import { issueStaffToken } from './staffTokens'

/**
 * Emergency Super Administrator by INVITATION (B04B, owner decision BL-3). There is no credential file and no generated
 * password anywhere: an existing active Super Administrator (the legacy `admin` role counts) invites the emergency account;
 * the holder opens the one-time link and chooses their own password, exactly like any other staff invitation.
 *
 *  - Idempotent and conservative: if a protected emergency account already exists nothing changes (no duplicate, no reset,
 *    no reactivation); if the email already belongs to any account the request is refused.
 *  - Only a Super Administrator can invite it (the audit record is the same mandatory, reason-bearing appointment event).
 *  - The account is a protected Super Admin (`isEmergency`): it cannot be demoted, deactivated or deleted from the CMS, and
 *    each sign-in alerts the other Super Admins (Users.ts).
 */
export type EmergencyResult =
  | { status: 'invited'; userId: string | number; emailed: boolean }
  | { status: 'exists' }
  | { status: 'refused'; reason: string }

const MAIL = /^\S+@\S+\.\S+$/
const baseUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || process.env.SITE_URL || 'http://localhost:3000').replace(/\/+$/, '')

export async function inviteEmergencySuperAdmin(payload: Payload, actor: any, input: { email: string; deliver?: Deliver }): Promise<EmergencyResult> {
  const who = staffIdentity(actor)
  if (!who || who.role !== 'superAdmin') return { status: 'refused', reason: 'Only a Super Administrator can invite the emergency account.' }
  assertCan(actor, 'staff.manage')
  const email = String(input.email || '').trim().toLowerCase()
  if (!MAIL.test(email)) return { status: 'refused', reason: 'A valid email address is required.' }

  const out = await atomic(payload, async (req): Promise<{ status: 'exists' } | { status: 'refused'; reason: string } | { status: 'created'; user: any; token: string }> => {
    const existing = await payload.find({ collection: 'users', req, depth: 0, limit: 1, overrideAccess: true, where: { isEmergency: { equals: true } } as any })
    if (existing.docs.length) return { status: 'exists' }
    const clash = await payload.count({ collection: 'users', req, overrideAccess: true, where: { email: { equals: email } } })
    if (clash.totalDocs) return { status: 'refused', reason: 'That email already belongs to a staff account.' }
    const user: any = await payload.create({
      collection: 'users', req, depth: 0, overrideAccess: true,
      context: { staffService: true, trustedProvisioning: true, generatedSecret: true },
      data: {
        email, name: 'Emergency Super Administrator', role: 'superAdmin', isEmergency: true,
        password: randomBytes(32).toString('base64url'), // unusable: the holder chooses their own through the invitation
        status: 'inactive', onboardingState: 'pending', mustChangePassword: false, createdBy: actor.id,
        roleHistory: [{ role: 'superAdmin', at: new Date().toISOString(), by: String(actor.id), reason: 'Emergency account invited' }],
      } as any,
    })
    const { token } = await issueStaffToken(payload, { purpose: 'staff_invite', userId: user.id, req })
    // Fail closed: no audit record, no emergency account.
    await recordAudit(actor, { category: 'staff', action: 'staff.superAdmin.appoint', resource: { type: 'users', id: user.id }, reason: 'Emergency Super Administrator invited', after: { role: 'superAdmin', isEmergency: true } }, { req })
    return { status: 'created', user, token }
  })
  if (out.status !== 'created') return out
  let emailed = false
  try {
    emailed = await (input.deliver ?? defaultDeliver(payload))(email, 'Your SATSUKI emergency administrator invitation', `You have been invited as the SATSUKI emergency administrator.\nChoose your password within 24 hours:\n${baseUrl()}/staff/accept?token=${out.token}\nKeep this account for emergencies only. If you were not expecting this, ignore this email.`, inviteHtml(`${baseUrl()}/staff/accept?token=${out.token}`, { role: 'superAdmin', emergency: true }))
  } catch (e) { swallow('email', 'emergency', 'invitationEmail')(e) } // the invitation can be reissued from the staff screen
  return { status: 'invited', userId: out.user.id, emailed }
}
