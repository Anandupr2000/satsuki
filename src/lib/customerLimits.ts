import type { Payload } from 'payload'
import { rateLimit, type CustomerLimitKind } from './rbac/loginThrottle'

/**
 * T35. Rate limits for the public shopper actions, on top of Payload's own per-account login lock.
 * Counted in the `auth-throttle` collection, so they hold across restarts and across servers that share ONE database.
 * They are NOT a distributed limiter for several database copies, and with SQLite that means one server.
 *
 * The network-address limit only applies when the address is known (TRUST_PROXY=true behind your own proxy, see
 * clientIp). Without it every visitor would share the address "unknown" and one bucket would block everybody, so only the
 * per-email limit applies then.
 */
export const CUSTOMER_LIMITS = {
  forgotEmail: { max: 5, windowMs: 3600_000 },
  forgotIp: { max: 20, windowMs: 3600_000 },
  registerIp: { max: 20, windowMs: 3600_000 },
  setupIp: { max: 30, windowMs: 15 * 60_000 },
} as const

const known = (ip?: string) => Boolean(ip) && ip !== 'unknown'

async function allow(payload: Payload, kind: CustomerLimitKind, value: string, lim: { max: number; windowMs: number }, now?: number) {
  return rateLimit(payload, { kind, value, max: lim.max, windowMs: lim.windowMs, now })
}

/** True when this forgot-password request may go ahead. Never tells the caller which limit applied. */
export async function allowForgot(payload: Payload, input: { email: string; ip?: string; now?: number }) {
  const a = await allow(payload, 'cust-forgot-email', input.email, CUSTOMER_LIMITS.forgotEmail, input.now)
  const b = known(input.ip) ? await allow(payload, 'cust-forgot-ip', input.ip!, CUSTOMER_LIMITS.forgotIp, input.now) : true
  return a && b
}
export async function allowRegister(payload: Payload, input: { ip?: string; now?: number }) {
  return known(input.ip) ? allow(payload, 'cust-register-ip', input.ip!, CUSTOMER_LIMITS.registerIp, input.now) : true
}
export async function allowSetupAttempt(payload: Payload, input: { ip?: string; now?: number }) {
  return known(input.ip) ? allow(payload, 'cust-setup-ip', input.ip!, CUSTOMER_LIMITS.setupIp, input.now) : true
}
