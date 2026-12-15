import { ensureConsentAccount, findCustomerByEmail } from './customer'
import { getTemplates, sendTemplated } from './email'
import { accountOrderUrl, createAccountUrl, setupUrl, trackUrl } from './orderLinks'
import { issueSetupToken, loadSetupSubject } from './setupTokens'
import { inr } from './format'

import { PAID_STATES } from './inventory'

// Coalesce concurrent Stripe deliveries per order, then re-read the durable sent marker.
const pending = new Map<number, Promise<void>>()
type Options = { customerId?: string | number | null }
export function afterOrderCreated(payload: any, order: { id: number }, opts: Options = {}) {
  const existing = pending.get(order.id)
  if (existing) return existing
  const task = notifyPaid(payload, order.id, opts).finally(() => pending.delete(order.id))
  pending.set(order.id, task)
  return task
}

async function notifyPaid(payload: any, id: number, opts: Options) {
  let order = await payload.findByID({ collection: 'orders', id, depth: 0 })
  if (!PAID_STATES.includes(order.status) || order.status === 'refunded') return
  // A shopper who asked for an account gets one now that the payment is confirmed (once, only with consent).
  if (order.accountOptIn && !order.accountOptInHandledAt) {
    try {
      await ensureConsentAccount(payload, order.id)
      order = await payload.findByID({ collection: 'orders', id, depth: 0 })
    } catch (e) {
      console.error('Account from order failed', e instanceof Error ? e.message : e) // never blocks the receipt
    }
  }
  // Only an active account counts here. An account made from this order that has no password yet
  // (customer linked, customerType still "guest") is treated as a guest, so the receipt carries the tracking link.
  let customer: any = order.customer && order.customerType === 'account' ? { id: order.customer } : null
  if (!customer && !order.customer && opts.customerId) {
    customer = await payload.findByID({ collection: 'customers', id: opts.customerId, depth: 0 }).catch(() => null)
  }
  if (!customer && !order.customer && order.customerEmail) {
    const c = await findCustomerByEmail(payload, order.customerEmail)
    if (c?.emailVerified) customer = c
  }
  let current = order
  if (customer && !order.customer) {
    current = await payload.update({ collection: 'orders', id: order.id, data: { customer: customer.id, customerType: 'account' } })
  }

  if (!current.customerEmail || current.orderReceivedEmailAt) return
  const tpl = (await getTemplates(payload)).orderReceived
  const isAccount = Boolean(customer)

  // T26. A shopper who ticked "create an account" gets a one-time "choose your password" link in this receipt.
  // Only when everything still holds: paid and not refunded, consent given and handled, the order's own new account,
  // same email, no password chosen yet (loadSetupSubject checks all of it). Existing accounts never qualify: for them no
  // account was made and the order was not attached. The code is issued here, right before the one send that uses it
  // (a new code cancels the older one, so it must never be issued for an email that will not go out).
  let setupLink = ''
  if (!isAccount && current.customer) {
    try {
      const customerId = typeof current.customer === 'object' ? current.customer.id : current.customer
      const grant = { tokenId: 0, customerId, orderId: current.id, purpose: 'email_setup' as const }
      if (await loadSetupSubject(payload, undefined, grant)) {
        const { token } = await issueSetupToken(payload, { purpose: 'email_setup', customerId, orderId: current.id })
        setupLink = setupUrl(token)
      }
    } catch (e) {
      // Never blocks the receipt, and nothing about the code is logged. Falls back to the normal guest receipt.
      console.error('Setup link failed', e instanceof Error ? e.message : 'unknown error')
      setupLink = ''
    }
  }
  const vars: Record<string, string> = {
    name: current.customerName || 'there',
    orderNumber: current.orderNumber,
    total: inr(Number(current.total) || 0),
    trackingLink: trackUrl(current),
    createAccountLink: createAccountUrl(current),
    accountOrderLink: accountOrderUrl(current.orderNumber),
    setupLink,
  }
  const res = await sendTemplated(payload, {
    to: current.customerEmail,
    kind: 'order-received',
    subject: tpl.subject,
    body: isAccount ? tpl.bodyAccount : setupLink ? tpl.bodySetup : tpl.bodyGuest,
    vars,
  })
  if (res.ok) await payload.update({ collection: 'orders', id: order.id, data: { orderReceivedEmailAt: new Date().toISOString() } })
}