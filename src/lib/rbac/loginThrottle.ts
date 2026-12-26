import type { Payload } from 'payload'
import { inTx } from './tx'
import { hashSetupToken } from '../orderToken'

/**
 * Staff sign-in limits (B03). Counted BEFORE the password is checked, so guessing during a cooldown is impossible and
 * parallel guesses are all counted; a successful sign-in clears the account counter.
 *  - per account (keyed by a hash of the email, whether or not the account exists, so nothing leaks):
 *    after 5 failed attempts wait 5 min, after 10 wait 15 min, after 15 (and every further 5) wait 60 min;
 *  - per network address: more than 30 attempts in 15 minutes -> 15 minute cooldown.
 * Cooldown is separate from account status: it never deactivates anything and ends by itself.
 */
export const ACCOUNT_COOLDOWN_MIN = (count: number) => (count > 0 && count % 5 === 0 ? (count >= 15 ? 60 : count >= 10 ? 15 : 5) : 0)
export const IP_WINDOW_MS = 15 * 60_000
export const IP_MAX_ATTEMPTS = 30
export type CustomerLimitKind = 'cust-forgot-email' | 'cust-forgot-ip' | 'cust-register-ip' | 'cust-setup-ip' | 'cust-restock-ip' | 'cust-restock-email'
const col = 'auth-throttle' as any
const key = (kind: string, value: string) => hashSetupToken('throttle:' + kind, value.trim().toLowerCase())

export type Gate = { allowed: true; newCooldown?: { count: number; minutes: number } } | { allowed: false; retryAt: string }

async function row(payload: Payload, req: any, k: string): Promise<any | null> {
  return (await payload.find({ collection: col, req, depth: 0, limit: 1, where: { key: { equals: k } } as any })).docs[0] ?? null
}

/** Call before checking a password. Counts the attempt when allowed. */
export async function gateLoginAttempt(payload: Payload, input: { email: string; ip?: string; now?: number; req?: any }): Promise<Gate> {
  const now = input.now ?? Date.now()
  return inTx(payload, input.req, async (req) => {
    const ak = key('account', input.email || '(none)')
    const ik = key('ip', input.ip || 'unknown')
    const [acct, ip] = [await row(payload, req, ak), await row(payload, req, ik)]
    for (const r of [acct, ip]) if (r?.cooldownUntil && new Date(r.cooldownUntil).getTime() > now) return { allowed: false as const, retryAt: r.cooldownUntil as string }

    const nowIso = new Date(now).toISOString()
    // account counter
    const count = (acct?.count ?? 0) + 1
    const mins = ACCOUNT_COOLDOWN_MIN(count)
    const aData: any = { key: ak, kind: 'account', count, lastAttemptAt: nowIso, cooldownUntil: mins ? new Date(now + mins * 60_000).toISOString() : null }
    // ip window
    const fresh = !ip?.windowStart || now - new Date(ip.windowStart).getTime() > IP_WINDOW_MS
    const ipCount = fresh ? 1 : (ip.count ?? 0) + 1
    const ipBlock = ipCount > IP_MAX_ATTEMPTS
    const iData: any = { key: ik, kind: 'ip', count: ipCount, windowStart: fresh ? nowIso : ip.windowStart, lastAttemptAt: nowIso, cooldownUntil: ipBlock ? new Date(now + IP_WINDOW_MS).toISOString() : null }
    for (const [existing, data] of [[acct, aData], [ip, iData]] as const)
      if (existing) await payload.update({ collection: col, req, id: existing.id, depth: 0, data }); else await payload.create({ collection: col, req, depth: 0, data })
    return { allowed: true as const, ...(mins ? { newCooldown: { count, minutes: mins } } : {}) }
  })
}

/** A successful sign-in clears the account counter (the network counter keeps its window). */
export async function clearLoginFailures(payload: Payload, email: string, outer?: any) {
  await inTx(payload, outer, async (req) => {
    const r = await row(payload, req, key('account', email))
    if (r) await payload.update({ collection: col, req, id: r.id, depth: 0, data: { count: 0, cooldownUntil: null } as any })
  })
}

/** Simple fixed-window limiter (used for password-reset requests). True = allowed, and the attempt is counted. */
export async function rateLimit(payload: Payload, input: { kind: CustomerLimitKind | 'reset-email' | 'reset-ip' | 'client-error-ip'; value: string; max: number; windowMs: number; now?: number }): Promise<boolean> {
  const now = input.now ?? Date.now()
  return inTx(payload, undefined, async (req) => {
    const k = key(input.kind, input.value || 'unknown')
    const r = await row(payload, req, k)
    const fresh = !r?.windowStart || now - new Date(r.windowStart).getTime() > input.windowMs
    const count = fresh ? 1 : (r.count ?? 0) + 1
    const data: any = { key: k, kind: input.kind, count, windowStart: fresh ? new Date(now).toISOString() : r.windowStart, lastAttemptAt: new Date(now).toISOString() }
    if (r) await payload.update({ collection: col, req, id: r.id, depth: 0, data }); else await payload.create({ collection: col, req, depth: 0, data })
    return count <= input.max
  })
}

/** Where a request came from. Forwarding headers are believed only when TRUST_PROXY=true (set it behind your own proxy). */
export function clientIp(headers: Headers | undefined): string {
  if (!headers) return 'unknown'
  if (process.env.TRUST_PROXY === 'true') {
    const first = (headers.get('x-forwarded-for') || '').split(',')[0].trim()
    if (first) return first
    const real = headers.get('x-real-ip')?.trim()
    if (real) return real
  }
  return 'unknown'
}
