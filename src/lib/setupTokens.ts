import { randomBytes } from 'node:crypto'
import type { Payload } from 'payload'
import { atomic, lockRows, wasPaid } from './inventory'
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

/** Makes a new code. The code itself is returned once, here, and is never stored.
 *  By default the older unused code for the same customer, order and purpose is cancelled. T33 passes `keepExisting`
 *  so a link already in the shopper's inbox keeps working until the replacement is really delivered (see lib/setupResend.ts). */
export async function issueSetupToken(
  payload: Payload,
  input: { purpose: SetupPurpose; customerId: Id; orderId: Id; now?: number; keepExisting?: boolean; maxLive?: number },
): Promise<{ token: string; expiresAt: string; tokenId: Id }> {
  if (!PURPOSES.includes(input.purpose)) throw new Error('Unknown setup purpose')
  const now = input.now ?? Date.now()
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(now + SETUP_TTL_MS[input.purpose]).toISOString()
  let tokenId: Id = 0
  await atomic(payload, async (req) => {
    if (!input.keepExisting) {
      await payload.update({
        collection: 'account-setup-tokens' as any, req, depth: 0, context: { stockHandled: true },
        where: { and: [
          { purpose: { equals: input.purpose } }, { customer: { equals: input.customerId } }, { order: { equals: input.orderId } },
          { consumedAt: { exists: false } }, { revokedAt: { exists: false } },
        ] } as any,
        data: { revokedAt: new Date(now).toISOString() } as any,
      })
    }
    if (input.keepExisting && input.maxLive) {
      // R1B receipt retries: older unused codes keep working, but at most `maxLive` stay live (the new one takes a place).
      const { docs } = await payload.find({
        collection: 'account-setup-tokens' as any, req, depth: 0, limit: 100, sort: 'createdAt',
        where: { and: [
          { purpose: { equals: input.purpose } }, { customer: { equals: input.customerId } }, { order: { equals: input.orderId } },
          { consumedAt: { exists: false } }, { revokedAt: { exists: false } },
        ] } as any,
      })
      for (const old of (docs as any[]).slice(0, Math.max(0, docs.length - Math.max(1, input.maxLive - 1)))) {
        await payload.update({ collection: 'account-setup-tokens' as any, req, id: old.id, depth: 0, context: { stockHandled: true }, data: { revokedAt: new Date(now).toISOString() } as any })
      }
    }
    const row: any = await payload.create({
      collection: 'account-setup-tokens' as any, req, depth: 0,
      data: { tokenHash: hashSetupToken(input.purpose, token), purpose: input.purpose, customer: input.customerId, order: input.orderId, expiresAt } as any,
    })
    tokenId = row.id
  })
  return { token, expiresAt, tokenId }
}

/** T33. Cancels one code by its row id (used when the email carrying it could not be sent). */
export async function revokeSetupTokenById(payload: Payload, id: Id) {
  await atomic(payload, (req) =>
    payload.update({ collection: 'account-setup-tokens' as any, req, id, depth: 0, context: { stockHandled: true }, data: { revokedAt: new Date().toISOString() } as any }))
}

/** T33. After a replacement code was delivered: cancels the other unused codes of the same customer, order and purpose. */
export async function revokeOtherSetupTokens(payload: Payload, where: { customerId: Id; orderId: Id; purpose: SetupPurpose; exceptId: Id }) {
  await atomic(payload, (req) =>
    payload.update({
      collection: 'account-setup-tokens' as any, req, depth: 0, context: { stockHandled: true },
      where: { and: [
        { purpose: { equals: where.purpose } }, { customer: { equals: where.customerId } }, { order: { equals: where.orderId } },
        { id: { not_equals: where.exceptId } }, { consumedAt: { exists: false } }, { revokedAt: { exists: false } },
      ] } as any,
      data: { revokedAt: new Date().toISOString() } as any,
    }))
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

/** Uses the code up inside a transaction the CALLER already holds (req.transactionID, e.g. from atomic()).
 *  It never opens a transaction of its own, so it can never nest one: with no open transaction it throws.
 *  The code is consumed together with whatever else the caller writes, and is restored if the caller rolls back. */
export async function consumeSetupTokenIn(payload: Payload, req: any, purpose: SetupPurpose, token: string, expect: SetupExpectation = {}, now = Date.now()) {
  if (!req?.transactionID) throw new Error('consumeSetupTokenIn needs an open transaction')
  const found = await lookup(payload, req, purpose, token, expect, now)
  if (!found) return null
  // B04C: single use across instances. Lock the row, then look again: a concurrent consumer that committed first wins.
  await lockRows(payload, req, 'account_setup_tokens', [found.row.id])
  const again: any = await payload.findByID({ collection: 'account-setup-tokens' as any, req, id: found.row.id, depth: 0 })
  if (again.consumedAt || again.revokedAt) return null
  await payload.update({
    collection: 'account-setup-tokens' as any, req, id: found.row.id, depth: 0, context: { stockHandled: true },
    data: { consumedAt: new Date(now).toISOString() } as any,
  })
  return found.grant
}

/** Uses the code up. Returns what it was bound to, or null for anything wrong: unknown, wrong purpose or
 *  order or customer, expired, cancelled, or already used. A second call with the same code always gets null. */
export async function consumeSetupToken(payload: Payload, purpose: SetupPurpose, token: string, expect: SetupExpectation = {}, now = Date.now()) {
  return atomic(payload, (req) => consumeSetupTokenIn(payload, req, purpose, token, expect, now))
}

/** Same as revokeSetupTokens, inside a transaction the caller already holds. */
export async function revokeSetupTokensIn(payload: Payload, req: any, where: { customerId: Id; orderId?: Id; purpose?: SetupPurpose }) {
  if (!req?.transactionID) throw new Error('revokeSetupTokensIn needs an open transaction')
  const and: any[] = [{ customer: { equals: where.customerId } }, { consumedAt: { exists: false } }, { revokedAt: { exists: false } }]
  if (where.orderId != null) and.push({ order: { equals: where.orderId } })
  if (where.purpose) and.push({ purpose: { equals: where.purpose } })
  const res: any = await payload.update({ collection: 'account-setup-tokens' as any, req, depth: 0, context: { stockHandled: true }, where: { and } as any, data: { revokedAt: new Date().toISOString() } as any })
  return Array.isArray(res?.docs) ? res.docs.length : 0
}

const sameEmail = (a: unknown, b: unknown) => {
  const x = String(a ?? '').trim().toLowerCase()
  return x !== '' && x === String(b ?? '').trim().toLowerCase()
}

export type SetupProblem = 'missing' | 'order_not_linked' | 'email_mismatch' | 'no_opt_in' | 'not_paid' | 'refunded' | 'not_guest_order' | 'not_pending_account'

/** The ONE rule for "may this order-made account still be activated?" (T25), pure so the staff pages (T33/T34) use the
 *  very same rule instead of a copy: the order is the paid, un-refunded, still-guest order the shopper opted in on, it belongs
 *  to this customer with the same email, and the customer is an order-made account that has not chosen a password.
 *  Returns null when eligible, otherwise the first problem found. A paid order that was later cancelled still qualifies. */
export function setupProblem(customer: any, order: any): SetupProblem | null {
  if (!customer || !order) return 'missing'
  if (!order.customer || String(idOf(order.customer)) !== String(customer.id)) return 'order_not_linked'
  if (!sameEmail(order.customerEmail, customer.email)) return 'email_mismatch'
  if (order.accountOptIn !== true || !order.accountOptInHandledAt) return 'no_opt_in'
  if (order.status === 'refunded') return 'refunded'
  if (!wasPaid(order)) return 'not_paid'
  if (order.customerType !== 'guest') return 'not_guest_order'
  if (customer.accountOrigin !== 'order_opt_in' || customer.passwordSet !== false || customer.setupCompletedAt) return 'not_pending_account'
  return null
}

/** T25. Loads the customer and order a code is bound to and returns them only if the account may still be activated
 *  (see setupProblem). Anything else gives null. Pass `req` to read inside the caller's transaction; omit it for a plain
 *  read (the page). Changes nothing. */
export async function loadSetupSubject(payload: Payload, req: any, grant: SetupGrant) {
  try {
    const opts = req ? { req } : {}
    const customer: any = await payload.findByID({ collection: 'customers', id: grant.customerId, depth: 0, ...opts } as any)
    const order: any = await payload.findByID({ collection: 'orders', id: grant.orderId, depth: 0, ...opts } as any)
    if (!customer || !order) return null
    if (String(customer.id) !== String(grant.customerId) || String(order.id) !== String(grant.orderId)) return null
    if (setupProblem(customer, order)) return null
    return { customer, order }
  } catch {
    return null
  }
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
