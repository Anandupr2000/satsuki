import type { Endpoint, PayloadRequest } from 'payload'
import { captureError } from '../obs/capture'
import { clientIp } from './loginThrottle'
import { currentSessionState, touchSession } from './sessions'
import { sameOrigin } from './roleConfigEndpoints'
import { approveEmailChange, cancelEmailChange, completeEmailChange, listApprovals, rejectEmailChange, requestEmailChange, type Tab } from './staffApprovals'
import { inviteEmergencySuperAdmin } from './emergency'
import { acceptInvitation, assignStaffRole, createStaff, setStaffStatus, reissueOnboarding, completePasswordReset, completeTemporaryPassword, requestPasswordReset } from './staffService'

/**
 * REST endpoints on /api/users/*. They REPLACE Payload's built-in forgot-password, reset-password and refresh-token
 * (custom endpoints are matched first), so staff recovery always uses our 30-minute single-use codes, rate limits and
 * session revocation, and a sign-in can never be extended past the 12-hour limit.
 */
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const read = async (req: PayloadRequest): Promise<Record<string, unknown>> => { try { const b = await (req as any).json(); return b && typeof b === 'object' ? b : {} } catch { return {} } }
const outcome = (o: any) => (o.ok ? json({ ok: true }) : json({ ok: false, reason: o.reason, problems: o.problems }, o.reason === 'weak' ? 400 : o.reason === 'failed' ? 500 : 400))
const guarded = async (fn: () => Promise<unknown>) => {
  try { return json({ ok: true, ...(await fn() as object) }) } catch (e: any) {
    const known = typeof e?.code === 'string' && typeof e?.status === 'number'
    if (!known) captureError({ category: 'auth', severity: 'error', module: 'staff-endpoints', operation: 'staff.mutation', error: e })
    return json(known ? { ok: false, code: e.code, message: e.message } : { ok: false, code: 'FAILED', message: 'Nothing was changed. Please try again.' }, known ? e.status : 500)
  }
}
const mutate = async (req: PayloadRequest, fn: (user: any, body: Record<string, unknown>) => Promise<unknown>) => {
  if (!req.user || (req.user as any).collection !== 'users' || !sameOrigin(req)) return json({ ok: false, code: 'FORBIDDEN' }, 403)
  const b = await read(req)
  return guarded(() => fn({ ...req.user, collection: 'users' }, b))
}

const uid = (req: PayloadRequest) => (/^\d+$/.test(String(req.routeParams?.id)) ? Number(req.routeParams?.id) : String(req.routeParams?.id))

export const staffEndpoints: Endpoint[] = [
  // B07: the one way to add staff. Signed-in + same-origin here; `createStaff` checks staff.manage / staff.role.assign again.
  {
    path: '/invite', method: 'post',
    handler: async (req) => {
      if (!req.user || (req.user as any).collection !== 'users' || !sameOrigin(req)) return json({ ok: false, code: 'FORBIDDEN' }, 403)
      const b = await read(req)
      try {
        const r = await createStaff(req.payload, { ...req.user, collection: 'users' }, { email: String(b.email ?? ''), name: String(b.name ?? ''), role: b.role as any, mode: b.mode as any, phone: typeof b.phone === 'string' ? b.phone : undefined, designation: typeof b.designation === 'string' ? b.designation : undefined, confirmSuperAdmin: b.confirmSuperAdmin === true })
        return json({ ok: true, mode: r.mode, emailed: r.emailed, temporaryPassword: r.temporaryPassword })
      } catch (e: any) {
        const known = typeof e?.code === 'string' && typeof e?.status === 'number'
        if (!known) captureError({ category: 'auth', severity: 'error', module: 'staff-endpoints', operation: 'staff.invite', error: e })
        return json(known ? { ok: false, code: e.code, message: e.message } : { ok: false, code: 'FAILED', message: 'Nothing was created. Please try again.' }, known ? e.status : 500)
      }
    },
  },
  // Resend: replaces an unused invitation / temporary password with a fresh one. reissueOnboarding checks staff.manage.
  { path: '/emergency-invite', method: 'post', handler: async (req) => mutate(req, (u, b) => inviteEmergencySuperAdmin(req.payload, u, { email: String(b.email ?? '') })) },
  { path: '/:id/role', method: 'post', handler: async (req) => mutate(req, (u, b) => assignStaffRole(req.payload, u, { userId: uid(req), role: b.role as any, reason: b.reason, confirmSuperAdmin: b.confirmSuperAdmin === true })) },
  { path: '/:id/status', method: 'post', handler: async (req) => mutate(req, (u, b) => setStaffStatus(req.payload, u, { userId: uid(req), status: b.status === 'inactive' ? 'inactive' : 'active', reason: b.reason })) },
  { path: '/:id/resend-invite', method: 'post', handler: async (req) => mutate(req, async (u) => { const r = await reissueOnboarding(req.payload, u, /^\d+$/.test(String(req.routeParams?.id)) ? Number(req.routeParams?.id) : String(req.routeParams?.id)); return { mode: r.mode, emailed: r.emailed, temporaryPassword: r.temporaryPassword } }) },
  // B08: shared approvals. Signed-in + same-origin for changes; the service re-checks permission, self-approval, expiry and state.
  {
    path: '/approvals', method: 'get',
    handler: async (req) => {
      if (!req.user || (req.user as any).collection !== 'users') return json({ ok: false, code: 'FORBIDDEN' }, 403)
      const t = String(new URL(req.url as string).searchParams.get('tab') || 'mine')
      const tab: Tab = t === 'review' || t === 'history' ? t : 'mine'
      return guarded(() => listApprovals(req.payload, { ...req.user, collection: 'users' }, tab))
    },
  },
  { path: '/email-change/request', method: 'post', handler: async (req) => mutate(req, (u, b) => requestEmailChange(req.payload, u, { newEmail: b.newEmail, reason: b.reason })) },
  { path: '/approvals/:id/approve', method: 'post', handler: async (req) => mutate(req, (u, b) => approveEmailChange(req.payload, u, String(req.routeParams?.id), { note: b.note })) },
  { path: '/approvals/:id/reject', method: 'post', handler: async (req) => mutate(req, (u, b) => rejectEmailChange(req.payload, u, String(req.routeParams?.id), { note: b.note })) },
  { path: '/approvals/:id/cancel', method: 'post', handler: async (req) => mutate(req, (u) => cancelEmailChange(req.payload, u, String(req.routeParams?.id))) },
  // Opened from the link in the NEW inbox; no sign-in needed, the single-use code is the proof.
  { path: '/email-change/verify', method: 'post', handler: async (req) => { const b = await read(req); return outcome(await completeEmailChange(req.payload, { token: String(b.token ?? '') })) } },
  {
    path: '/session-status', method: 'get',
    handler: async (req) => {
      const sid = (req.user as any)?._sid
      if (!req.user || (req.user as any).collection !== 'users' || !sid) return json({ status: 'none' }, 401)
      return json(await currentSessionState(req.payload, sid))
    },
  },
  {
    path: '/session-touch', method: 'post',
    handler: async (req) => {
      const sid = (req.user as any)?._sid
      if (!sid || (req.user as any).collection !== 'users') return json({ ok: false }, 401)
      return json({ ok: await touchSession(req.payload, sid) })
    },
  },
  { path: '/forgot-password', method: 'post', handler: async (req) => { const b = await read(req); await requestPasswordReset(req.payload, { email: String(b.email ?? ''), ip: clientIp(req.headers) }); return json({ ok: true }) } },
  { path: '/reset-password', method: 'post', handler: async (req) => { const b = await read(req); return outcome(await completePasswordReset(req.payload, { token: String(b.token ?? ''), password: String(b.password ?? '') })) } },
  { path: '/accept-invite', method: 'post', handler: async (req) => { const b = await read(req); return outcome(await acceptInvitation(req.payload, { token: String(b.token ?? ''), password: String(b.password ?? ''), name: typeof b.name === 'string' ? b.name : undefined })) } },
  {
    path: '/change-temporary-password', method: 'post',
    handler: async (req) => {
      const b = await read(req)
      let user: any = req.user
      if (!user) {
        // Not signed in (their access is blocked until the change): prove the temporary password, counted by the sign-in limits.
        try { user = (await req.payload.login({ collection: 'users', data: { email: String(b.email ?? ''), password: String(b.temporaryPassword ?? '') }, req })).user } catch { return json({ ok: false, reason: 'invalid' }, 400) }
      }
      return outcome(await completeTemporaryPassword(req.payload, user, String(b.password ?? '')))
    },
  },
  { path: '/refresh-token', method: 'post', handler: async () => json({ message: 'Sessions cannot be extended. Sign in again when asked.' }, 403) },
]
