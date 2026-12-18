import { JWTAuthentication, type AuthStrategy, type Payload } from 'payload'
import { atomic } from '../inventory'
import { inTx } from './tx'
import { resolveRole } from './identity'
import { currentRoleConfig } from './roleConfigRead'
import { swallow } from '../obs/capture'

/**
 * Staff sessions (B03).
 *  - absolute limit 12 h: the sign-in token itself lasts 12 h (`tokenExpiration`) and cannot be refreshed;
 *  - inactivity limit 60 min, warning 5 min before: every normal request moves the idle clock; requests marked
 *    `X-Satsuki-Background: 1` (status polling) never do. Idle sessions are removed on the next request;
 *  - revocation: clearing a person's Payload sessions makes every token they hold useless at once, and the
 *    matching activity records are marked revoked. Used on password/reset/role/permission changes and deactivation;
 *  - logout revokes the current session (Payload) and marks our record.
 * The check lives in an authentication strategy that runs BEFORE Payload's own JWT strategy; if it rejects, it also
 * removes the Payload session, so the JWT strategy cannot accept the same token afterwards.
 */
export const INACTIVITY_MS = 60 * 60_000
export const WARNING_MS = 5 * 60_000
export const ABSOLUTE_MS = 12 * 3600_000
const TOUCH_THROTTLE_MS = 30_000
const col = 'staff-sessions' as any

export type SessionState = { status: 'ok' | 'idle' | 'expired' | 'revoked'; idleExpiresAt?: string; absoluteExpiresAt?: string; secondsLeft?: number; warn?: boolean }

export function sessionState(rec: { createdAt: string; lastActivityAt: string; revokedAt?: string | null } | null, now = Date.now()): SessionState {
  if (!rec) return { status: 'revoked' }
  if (rec.revokedAt) return { status: 'revoked' }
  const absolute = new Date(rec.createdAt).getTime() + ABSOLUTE_MS
  const idle = new Date(rec.lastActivityAt).getTime() + INACTIVITY_MS
  if (now >= absolute) return { status: 'expired' }
  if (now >= idle) return { status: 'idle' }
  const end = Math.min(absolute, idle)
  return { status: 'ok', idleExpiresAt: new Date(idle).toISOString(), absoluteExpiresAt: new Date(absolute).toISOString(), secondsLeft: Math.floor((end - now) / 1000), warn: end - now <= WARNING_MS }
}

export const sidFromToken = (token: string): string | null => {
  try { const p = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')); return typeof p.sid === 'string' ? p.sid : null } catch { return null }
}

export async function recordSession(payload: Payload, input: { sid: string; userId: string | number; permissionVersion?: number; roleConfigVersion?: number; now?: number; req?: any }) {
  const at = new Date(input.now ?? Date.now()).toISOString()
  await inTx(payload, input.req, (req) => payload.create({ collection: col, req, depth: 0, data: { sid: input.sid, user: input.userId, lastActivityAt: at, permissionVersion: input.permissionVersion ?? 0, roleConfigVersion: input.roleConfigVersion ?? 0 } as any }))
}

async function findSession(payload: Payload, sid: string): Promise<any | null> {
  return (await payload.find({ collection: col, depth: 0, limit: 1, where: { sid: { equals: sid } } as any, overrideAccess: true })).docs[0] ?? null
}

/** Removes one session (or all of a person's) from Payload and marks our records. */
export async function revokeStaffSessions(payload: Payload, userId: string | number, opts: { onlySid?: string; req?: any } = {}) {
  const run = async (req: any) => {
    const u: any = await payload.findByID({ collection: 'users', id: userId, depth: 0, req, overrideAccess: true })
    const keep = opts.onlySid ? (u.sessions || []).filter((s: any) => s.id !== opts.onlySid) : []
    await payload.update({ collection: 'users', id: userId, req, depth: 0, overrideAccess: true, context: { staffService: true }, data: { sessions: keep } as any })
    const and: any[] = [{ user: { equals: userId } }, { revokedAt: { exists: false } }]
    if (opts.onlySid) and.push({ sid: { equals: opts.onlySid } })
    await payload.update({ collection: col, req, depth: 0, where: { and } as any, data: { revokedAt: new Date().toISOString() } as any })
  }
  if (opts.req) await run(opts.req)
  else await atomic(payload, run)
}

/** Payload auth strategy. Wraps the JWT strategy and adds idle/absolute/revocation checks for staff. */
export const staffSessionStrategy: AuthStrategy = {
  name: 'satsuki-staff-session',
  authenticate: async (args: any) => {
    const result: any = await JWTAuthentication({ headers: args.headers, payload: args.payload, isGraphQL: args.isGraphQL, strategyName: 'satsuki-staff-session' } as any)
    const user = result?.user
    if (!user || user.collection !== 'users') return result // shoppers and visitors: unchanged
    const payload: Payload = args.payload
    const sid: string | undefined = user._sid
    if (!sid) return { user: null }
    const rec = await findSession(payload, sid)
    const now = Date.now()
    const st = sessionState(rec ? { createdAt: rec.createdAt, lastActivityAt: rec.lastActivityAt, revokedAt: rec.revokedAt } : null, now)
    if (st.status !== 'ok') {
      await revokeStaffSessions(payload, user.id, { onlySid: sid }).catch(swallow('auth', 'sessions', 'revokeStaffSessions'))
      return { user: null }
    }
    // B05: a publish makes every older session of that role invalid on every instance, the moment it commits.
    const role = resolveRole(user.role)
    if (role) {
      const config = await currentRoleConfig(payload, role)
      if (Number(rec.roleConfigVersion ?? 0) !== config.version) {
        await revokeStaffSessions(payload, user.id, { onlySid: sid }).catch(swallow('auth', 'sessions', 'revokeStaffSessions'))
        return { user: null }
      }
      user.roleConfig = config // always set here, so nothing stored or sent by a client is ever used
    }
    const background = args.headers?.get?.('x-satsuki-background') === '1'
    if (!background && now - new Date(rec.lastActivityAt).getTime() > TOUCH_THROTTLE_MS) {
      await atomic(payload, (req) => payload.update({ collection: col, req, id: rec.id, depth: 0, data: { lastActivityAt: new Date(now).toISOString() } as any })).catch(() => undefined)
    }
    return result
  },
}

/** Marks activity explicitly ("Stay signed in"). */
export async function touchSession(payload: Payload, sid: string, now = Date.now()) {
  const rec = await findSession(payload, sid)
  if (!rec) return false
  if (sessionState({ createdAt: rec.createdAt, lastActivityAt: rec.lastActivityAt, revokedAt: rec.revokedAt }, now).status !== 'ok') return false
  await atomic(payload, (req) => payload.update({ collection: col, req, id: rec.id, depth: 0, data: { lastActivityAt: new Date(now).toISOString() } as any }))
  return true
}

export async function currentSessionState(payload: Payload, sid: string, now = Date.now()): Promise<SessionState> {
  const rec = await findSession(payload, sid)
  return sessionState(rec ? { createdAt: rec.createdAt, lastActivityAt: rec.lastActivityAt, revokedAt: rec.revokedAt } : null, now)
}

/**
 * Payload tries its own `local-jwt` strategy after ours when ours returns no user. For staff that would undo an idle,
 * expired or out-of-date rejection, so it may only authenticate non-staff. Call once at start-up.
 */
export function blockStaffJwtFallback(payload: Payload) {
  const jwt: any = (payload as any).authStrategies?.find((s: any) => s.name === 'local-jwt')
  if (!jwt || jwt.satsukiGuarded) return
  const original = jwt.authenticate
  jwt.authenticate = async (args: any) => {
    const result: any = await original(args)
    return result?.user?.collection === 'users' ? { ...result, user: null } : result
  }
  jwt.satsukiGuarded = true
}
