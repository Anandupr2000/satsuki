import type { Payload } from 'payload'
import { sendEmail } from '../email'
import { noticeHtml } from './staffMail'
import { swallow } from '../obs/capture'

/**
 * Essential security emails to the other active Super Admins. Never contains secrets, passwords, codes or the
 * account's email: just that something happened and where to look. Best effort: a mail problem never blocks the
 * sign-in or the action that triggered it (the in-app alert and audit record are B04).
 */
export type Deliver = (to: string, subject: string, text: string, html?: string) => Promise<boolean>

export const defaultDeliver = (payload: Payload): Deliver => async (to, subject, text, html) => {
  const res = await sendEmail(payload, { to, kind: 'staff-security', subject, text, html: html ?? noticeHtml(subject, text) })
  return res.ok
}

export async function alertSuperAdmins(payload: Payload, input: { subject: string; text: string; excludeUserId?: string | number; deliver?: Deliver }): Promise<number> {
  const deliver = input.deliver ?? defaultDeliver(payload)
  const { docs } = await payload.find({
    collection: 'users', depth: 0, limit: 100, pagination: false, overrideAccess: true,
    where: { and: [{ status: { not_equals: 'inactive' } }, { or: [{ role: { equals: 'superAdmin' } }, { role: { equals: 'admin' } }] }] } as any,
  })
  let sent = 0
  for (const u of docs as any[]) {
    if (input.excludeUserId != null && String(u.id) === String(input.excludeUserId)) continue
    if (u.onboardingState === 'pending') continue
    try { if (await deliver(u.email, input.subject, input.text)) sent++ } catch (e) { swallow('email', 'alerts', 'alertSuperAdmin')(e) }
  }
  return sent
}
