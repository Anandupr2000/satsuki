import type { Payload } from 'payload'
import { recordAudit, tryAudit } from './rbac/audit'
import { can } from './rbac/engine'
import { getTemplates, sendTemplated } from './email'
import { inr } from './format'
import { accountOrderUrl, createAccountUrl, setupUrl, trackUrl } from './orderLinks'
import { issueSetupToken, revokeOtherSetupTokens, revokeSetupTokenById, setupProblem } from './setupTokens'
import { swallow } from './obs/capture'

/**
 * T33. A staff member re-sends the "choose your password" email to an order-made account that is still waiting for one.
 *
 * - Authorization is checked here, on the server, every time (permission customers.setup.resend); nothing from the
 *   browser (role, customer id) is trusted beyond the id of the customer to act on.
 * - Eligibility is the SAME rule the setup page and action use (setupProblem in lib/setupTokens.ts): paid, un-refunded,
 *   opted-in, still-guest order of this customer, same email, account still without a password. A paid order that was
 *   cancelled later still qualifies (owner decision); a refunded one does not.
 * - Reuses the existing token (hashed, purpose email_setup, bound to customer + order, 24 hours, single use) and the
 *   existing `bodySetup` email template. The code is never stored, logged, audited or returned: staff only learn "sent".
 * - A link already sent keeps working until its replacement has really been delivered. Only then are the older unused
 *   codes cancelled; if the email fails the new code is cancelled and the old one is untouched.
 * - Cooldown: at least 10 minutes between sends and at most 5 sends per 24 hours for one account and order. The
 *   count comes from the token rows themselves (the original receipt link counts as the first), so no new storage is needed.
 *   Two clicks at once are refused ("busy") by an in-process guard, which, like the stock lock, suits one server.
 * - Audit is mandatory and fails closed: if the audit record cannot be written, nothing is issued or sent.
 */
export const RESEND_COOLDOWN_MS = 10 * 60 * 1000
export const RESEND_MAX_PER_DAY = 5
const DAY_MS = 24 * 60 * 60 * 1000
const MAIL_RE = /^\S+@\S+\.\S+$/
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/

export type ResendStatus = 'sent' | 'forbidden' | 'not_found' | 'ineligible' | 'cooldown' | 'busy' | 'email_failed' | 'audit_unavailable'
export type ResendOutcome = { status: ResendStatus; retryAt?: string; expiresAt?: string }
type SendFn = typeof sendTemplated

const inFlight = new Set<string>()
const idOf = (v: any) => (v && typeof v === 'object' ? v.id : v)

export async function resendSetupLink(
  payload: Payload,
  user: unknown,
  customerId: unknown,
  opts: { now?: number; send?: SendFn } = {},
): Promise<ResendOutcome> {
  const actor: any = user
  if (!can(actor, 'customers.setup.resend')) {
    if (actor?.collection === 'users') await tryAudit(actor, { category: 'auth', action: 'customer.setupLink.resend', outcome: 'denied' })
    return { status: 'forbidden' }
  }
  const idText = typeof customerId === 'number' ? String(customerId) : typeof customerId === 'string' ? customerId : ''
  if (!ID_RE.test(idText)) return { status: 'not_found' }
  if (inFlight.has(idText)) return { status: 'busy' }
  inFlight.add(idText)
  try {
    const now = opts.now ?? Date.now()
    const customer: any = await payload.findByID({ collection: 'customers', id: idText, depth: 0 }).catch(() => null)
    if (!customer) return { status: 'not_found' }

    const { docs: orders } = await payload.find({
      collection: 'orders', depth: 0, limit: 10, sort: '-createdAt',
      where: { and: [{ customer: { equals: customer.id } }, { accountOptIn: { equals: true } }] } as any,
    })
    const order: any = orders.find((o: any) => !setupProblem(customer, o))
    if (!order || !MAIL_RE.test(String(customer.email || '')) || !MAIL_RE.test(String(order.customerEmail || ''))) return { status: 'ineligible' }

    // Cooldown and daily cap, from the token rows (newest first).
    const { docs: recent } = await payload.find({
      collection: 'account-setup-tokens' as any, depth: 0, limit: RESEND_MAX_PER_DAY, sort: '-createdAt',
      where: { and: [
        { customer: { equals: customer.id } }, { order: { equals: order.id } }, { purpose: { equals: 'email_setup' } },
        { createdAt: { greater_than: new Date(now - DAY_MS).toISOString() } },
      ] } as any,
    })
    const times = recent.map((r: any) => new Date(r.createdAt).getTime())
    let retryAt = 0
    if (times.length && now - times[0] < RESEND_COOLDOWN_MS) retryAt = times[0] + RESEND_COOLDOWN_MS
    if (times.length >= RESEND_MAX_PER_DAY) retryAt = Math.max(retryAt, times[RESEND_MAX_PER_DAY - 1] + DAY_MS)
    if (retryAt > now) return { status: 'cooldown', retryAt: new Date(retryAt).toISOString() }

    // Mandatory audit first: no record, no link.
    const resource = { type: 'customer', id: customer.id }
    try {
      await recordAudit(actor, { category: 'auth', action: 'customer.setupLink.resend', resource, after: { orderNumber: order.orderNumber, status: 'requested' } })
    } catch {
      return { status: 'audit_unavailable' }
    }

    const customerKey = customer.id
    let issued: { token: string; expiresAt: string; tokenId: string | number } | null = null
    try {
      issued = await issueSetupToken(payload, { purpose: 'email_setup', customerId: customerKey, orderId: order.id, keepExisting: true, now })
      const tpl = (await getTemplates(payload)).orderReceived
      const send = opts.send ?? sendTemplated
      const res = await send(payload, {
        to: customer.email,
        kind: 'setup-resend',
        subject: tpl.subject,
        body: tpl.bodySetup,
        vars: {
          name: order.customerName || customer.name || 'there',
          orderNumber: order.orderNumber,
          total: inr(Number(order.total) || 0),
          trackingLink: trackUrl(order),
          createAccountLink: createAccountUrl(order),
          accountOrderLink: accountOrderUrl(order.orderNumber),
          setupLink: setupUrl(issued.token),
        },
      })
      if (!res.ok) throw new Error('send failed')
      await revokeOtherSetupTokens(payload, { customerId: customerKey, orderId: order.id, purpose: 'email_setup', exceptId: issued.tokenId })
      return { status: 'sent', expiresAt: issued.expiresAt }
    } catch (e) {
      console.error('Setup link resend failed') // nothing about the code or the address is logged
      if (issued) await revokeSetupTokenById(payload, issued.tokenId).catch(swallow('auth', 'setupResend', 'revokeEarlierSetupLink')) // the earlier link stays usable
      await tryAudit(actor, { category: 'auth', action: 'customer.setupLink.resend', outcome: 'failed', resource, after: { orderNumber: order.orderNumber, status: 'email_failed' } })
      return { status: 'email_failed' }
    }
  } finally {
    inFlight.delete(idText)
  }
}
