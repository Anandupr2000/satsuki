import type { Endpoint, PayloadRequest } from 'payload'
import { clientIp } from './loginThrottle'
import { currentSessionState, touchSession } from './sessions'
import { acceptInvitation, completePasswordReset, completeTemporaryPassword, requestPasswordReset } from './staffService'

/**
 * REST endpoints on /api/users/*. They REPLACE Payload's built-in forgot-password, reset-password and refresh-token
 * (custom endpoints are matched first), so staff recovery always uses our 30-minute single-use codes, rate limits and
 * session revocation, and a sign-in can never be extended past the 12-hour limit.
 */
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const read = async (req: PayloadRequest): Promise<Record<string, unknown>> => { try { const b = await (req as any).json(); return b && typeof b === 'object' ? b : {} } catch { return {} } }
const outcome = (o: any) => (o.ok ? json({ ok: true }) : json({ ok: false, reason: o.reason, problems: o.problems }, o.reason === 'weak' ? 400 : o.reason === 'failed' ? 500 : 400))

export const staffEndpoints: Endpoint[] = [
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
