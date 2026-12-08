import { randomBytes } from 'node:crypto'
import type { Payload } from 'payload'
import { atomic } from './inventory'
import { hashSetupToken } from './orderToken'

/**
 * One-time codes for choosing a password on an account made from an order (T23).
 *
 * - Only the hash is stored (purpose included), so a leaked database gives nobody a working link.
 * - Each code belongs to one purpose, one customer and one order, and is checked against all three.
 * - A code works once: it is consumed inside a database transaction, behind the same in-process lock the
 *   stock code uses, so two simultaneous uses cannot both succeed. (On a multi-server Postgres set-up,
 *   replace the lock with a row-level conditional UPDATE.)
 * - Issuing a new code for the same customer, order and purpose cancels the older one.
 * - Email codes last 24 hours, browser codes 30 minutes. Browser codes are the only ones a thank-you
 *   page may hand out, and a browser code never proves the email address (see T31).
 */
export type SetupPurpose = 'email_setup' | 'browser_setup'
export const SETUP_TTL_MS: Record<SetupPurpose, number> = {
  email_setup: 24 * 60 * 60 * 1000,
  browser_setup: 30 * 60 * 1000,
}
const PURPOSES = Object.keys(SETUP_TTL_MS) as SetupPurpose[]
const SHAPE = /^[A-Za-z0-9_-]{43}$/ // 32 random bytes, base64url

type Id = string | number
export type SetupGrant = { tokenId: Id; customerId: Id; orderId: Id; purpose: SetupPurpose }
export type SetupExpectation = { orderNumber?: string; orderId?: Id; customerId?: Id }

const idOf = (v: any): Id => (v && typeof v === 'object' ? v.id : v)

/** Makes a new code. The code itself is returned once, here, and is never stored. */
export async function issueSetupToken(
  payload: Payload,
  input: { purpose: SetupPurpose; customerId: Id; orderId: Id; now?: number },
): Promise<{ token: string; expiresAt: string }> {
  if (!PURPOSES.includes(input.purpose)) throw new Error('Unknown setup purpose')
  const now = input.now ?? Date.now()
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now + SETUP_TTL_MS[input.purpose]).toISOString()
  await atomic(payload, async (req) => {
    await payload.update({
      collection: 'account-setup-tokens' as any, req, depth: 0, context: { stockHandled: true },
      where: { and: [
        { purpose: { equals: input.purpose } }, { customer: { equals: input.customerId } }, { order: { equals: input.orderId } },
        { consumedAt: { exists: false } }, { revokedAt: { exists: false } },
      ] } as any,
      data: { revokedAt: new Date(now).toISOString() } as any,
    })
    await payload.create({
      collection: 'account-setup-tokens' as any, req, depth: 0,
      data: { tokenHash: hashSetupToken(input.purpose, token), purpose: input.purpose, customer: input.customerId, order: input.orderId, expiresAt } as any,
    })
  })
  return { token, expiresAt }
}

async function lookup(payload: Payload, req: any, purpose: SetupPurpose, token: string, expect: SetupExpectation, now: number) {
  if (!PURPOSES.includes(purpose) || typeof token !== 'string' || !SHAPE.test(token)) return null
  const { docs } = await payload.find({
    collection: 'account-setup-tokens' as any, req, depth: 0, limit: 1,
    where: { tokenHash: { equals: hashSetupToken(purpose, token) } } as any,
  })
  const row: any = docs[0]
  if (!row || row.purpose !== purpose || row.consumedAt || row.revokedAt) return null
  if (!row.expiresAt || new Date(row.expiresAt).getTime() <= now) return null
  if (expect.customerId != null && String(idOf(row.customer)) !== String(expect.customerId)) return null
  const orderId = idOf(row.order)
  if (expect.orderId != null && String(orderId) !== String(expect.orderId)) return null
  if (expect.orderNumber != null) {
    const order: any = await payload.findByID({ collection: 'orders', id: orderId, depth: 0, req }).catch(() => null)
    if (!order || order.orderNumber !== expect.orderNumber) return null
  }
  return { row, grant: { tokenId: row.id, customerId: idOf(row.customer), orderId, purpose } as SetupGrant }
}

/** Is this code good right now? Changes nothing, so a page can use it to decide what to show. */
export async function checkSetupToken(payload: Payload, purpose: SetupPurpose, token: string, expect: SetupExpectation = {}, now = Date.now()) {
  const found = await lookup(payload, undefined, purpose, token, expect, now)
  return found ? found.grant : null
}

/** Uses the code up. Returns what it was bound to, or null for anything wrong: unknown, wrong purpose or
 *  order or customer, expired, cancelled, or already used. A second call with the same code always gets null. */
export async function consumeSetupToken(payload: Payload, purpose: SetupPurpose, token: string, expect: SetupExpectation = {}, now = Date.now()) {
  return atomic(payload, async (req) => {
    const found = await lookup(payload, req, purpose, token, expect, now)
    if (!found) return null
    await payload.update({
      collection: 'account-setup-tokens' as any, req, id: found.row.id, depth: 0, context: { stockHandled: true },
      data: { consumedAt: new Date(now).toISOString() } as any,
    })
    return found.grant
  })
}

/** Cancels every unused code for a customer (and, optionally, one order or one purpose). */
export async function revokeSetupTokens(payload: Payload, where: { customerId: Id; orderId?: Id; purpose?: SetupPurpose }) {
  const and: any[] = [{ customer: { equals: where.customerId } }, { consumedAt: { exists: false } }, { revokedAt: { exists: false } }]
  if (where.orderId != null) and.push({ order: { equals: where.orderId } })
  if (where.purpose) and.push({ purpose: { equals: where.purpose } })
  const res: any = await atomic(payload, (req) =>
    payload.update({ collection: 'account-setup-tokens' as any, req, depth: 0, context: { stockHandled: true }, where: { and } as any, data: { revokedAt: new Date().toISOString() } as any }))
  return Array.isArray(res?.docs) ? res.docs.length : 0
}

/** Housekeeping: removes codes that ended more than a week ago. Safe to run any time. */
export async function purgeSetupTokens(payload: Payload, now = Date.now()) {
  const cutoff = new Date(now - 7 * 24 * 3600 * 1000).toISOString()
  const res: any = await payload.delete({
    collection: 'account-setup-tokens' as any, depth: 0,
    where: { or: [{ expiresAt: { less_than: cutoff } }, { consumedAt: { less_than: cutoff } }, { revokedAt: { less_than: cutoff } }] } as any,
  })
  return Array.isArray(res?.docs) ? res.docs.length : 0
}
