/**
 * B04B — private evidence files. Ordinary media is public; payment screenshots (financial / customer evidence) are not.
 * Access = signed-in staff holding the file's permission, via a short-lived link bound to that person, and every open is
 * audited as restricted access. Pure helpers here; the route is src/app/store/admin/private-file/route.ts.
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { can } from './engine'

export const FILE_LINK_TTL_MS = 5 * 60_000
export const PRIVATE_FILES: Readonly<Record<string, { permission: string; area: string }>> = Object.freeze({
  'payment-proofs': { permission: 'payments.read', area: 'payment-screenshot' },
})
export const isPrivateCollection = (c: unknown): c is string => typeof c === 'string' && Object.prototype.hasOwnProperty.call(PRIVATE_FILES, c)
export const canOpenPrivateFile = (user: unknown, collection: unknown): boolean => isPrivateCollection(collection) && can(user, PRIVATE_FILES[collection].permission)

type Link = { userId: string | number; collection: string; id: string | number }
const mac = (secret: string, l: Link, exp: number) => createHmac('sha256', 'satsuki-private-file:' + secret).update(`${l.userId}|${l.collection}|${l.id}|${exp}`).digest('base64url')
export function signFileLink(secret: string, l: Link, now = Date.now(), ttl = FILE_LINK_TTL_MS): { exp: number; sig: string } {
  const exp = now + ttl
  return { exp, sig: mac(secret, l, exp) }
}
export function verifyFileLink(secret: string, l: Link, exp: unknown, sig: unknown, now = Date.now()): boolean {
  const e = Number(exp)
  if (!Number.isFinite(e) || e <= now || e - now > FILE_LINK_TTL_MS || typeof sig !== 'string') return false
  const a = Buffer.from(mac(secret, l, e)), b = Buffer.from(sig)
  return a.length === b.length && timingSafeEqual(a, b)
}
