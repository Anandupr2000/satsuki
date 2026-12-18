import { ensureConsentAccount, findCustomerByEmail } from './customer'
import { getTemplates, sendTemplated } from './email'
import { accountOrderUrl, createAccountUrl, setupUrl, trackUrl } from './orderLinks'
import { issueSetupToken, loadSetupSubject, revokeSetupTokenById } from './setupTokens'
import { inr } from './format'
import { claimReceipt, dueReceiptOrders, markReceiptSent, releaseReceipt, RECEIPT_FALLBACK_AFTER, RECEIPT_HARD_MAX } from './receiptClaim'

import { PAID_STATES } from './inventory'
import { swallow } from './obs/capture'

// Coalesce concurrent deliveries inside this process. This is only an optimisation: correctness across restarts and
// across several app processes comes from the durable lease in receiptClaim.ts (R1B), never from this map.
const pending = new Map<number, Promise<ReceiptOutcome>>()
type Options = { customerId?: string | number | null; now?: number }
export type ReceiptOutcome = 'sent' | 'sent_unmarked' | 'already_sent' | 'not_paid' | 'claim_lost' | 'retry' | 'error'

// One PII-free line per outcome: order id, event, attempt, short code. Never an address, link, code or password.
const logReceipt = (event: string, orderId: number, attempt?: number, code?: string) =>
  console.info(JSON.stringify({ scope: 'receipt', event, order: orderId, ...(attempt != null ? { attempt } : {}), ...(code ? { code } : {}) }))

export function afterOrderCreated(payload: any, order: { id: number }, opts: Options = {}) {
  const existing = pending.get(order.id)
  if (existing) return existing
  const task = notifyPaid(payload, order.id, opts).finally(() => pending.delete(order.id))
  pending.set(order.id, task)
  return task
}

/**
 * For the UPI staff-confirmation hook. The hook runs BEFORE the staff save has committed, and it must not hold that
 * save open, so it starts this detached. It waits (bounded) until the paid state is visible, then runs the normal flow.
 * If it never becomes visible, or anything throws, nothing is lost: the sweep (retryPendingReceipts) picks the order up.
 */
export async function afterOrderCreatedWhenVisible(payload: any, orderId: number, opts: { waitMs?: number; stepMs?: number } = {}) {
  const end = Date.now() + (opts.waitMs ?? 10_000)
  for (;;) {
    const o = await payload.findByID({ collection: 'orders', id: orderId, depth: 0 }).catch(() => null)
    if (o && PAID_STATES.includes(o.status)) return afterOrderCreated(payload, { id: orderId })
    if (Date.now() >= end) {
      logReceipt('upi_paid_not_visible', orderId)
      return 'retry' as ReceiptOutcome
    }
    await new Promise((r) => setTimeout(r, opts.stepMs ?? 150))
  }
}

/** Retries receipts that are paid but not confirmed sent (failed sends, interrupted sends, orders nobody started). Safe to call often. */
export async function retryPendingReceipts(payload: any, now = Date.now()) {
  const ids = await dueReceiptOrders(payload, now)
  const result: Record<ReceiptOutcome, number> = { sent: 0, sent_unmarked: 0, already_sent: 0, not_paid: 0, claim_lost: 0, retry: 0, error: 0 }
  for (const id of ids) result[await afterOrderCreated(payload, { id }, { now })]++
  return { due: ids.length, ...result }
}

async function flagForStaff(payload: any, orderId: number, note: string) {
  try {
    const o: any = await payload.findByID({ collection: 'orders', id: orderId, depth: 0 })
    const prior = String(o.reviewNote || '')
    await payload.update({ collection: 'orders', id: orderId, depth: 0, context: { stockHandled: true }, data: { needsReview: true, reviewNote: prior.includes(note) ? prior : (prior ? prior + '\n' : '') + note } })
  } catch (e) { swallow('order', 'order', 'flagNeedsReview')(e) }
}

async function notifyPaid(payload: any, id: number, opts: Options): Promise<ReceiptOutcome> {
  let order = await payload.findByID({ collection: 'orders', id, depth: 0 })
  if (!PAID_STATES.includes(order.status) || order.status === 'refunded') return 'not_paid'
  if (order.orderReceivedEmailAt) return 'already_sent' // the provider already accepted this receipt
  if (!order.customerEmail) return 'already_sent' // nobody to write to

  // Take the durable lease. Exactly one caller (in any process) proceeds; the others stop here without side effects.
  let claimed = false
  try {
    claimed = await claimReceipt(payload, id, opts.now)
  } catch {
    logReceipt('claim_error', id) // database busy for too long: nothing was taken, the sweep tries again
    return 'error'
  }
  if (!claimed) {
    logReceipt('claim_lost', id)
    return 'claim_lost'
  }
  order = await payload.findByID({ collection: 'orders', id, depth: 0 })
  const attempt = Number(order.receiptAttempts) || 1
  const fallback = attempt >= RECEIPT_FALLBACK_AFTER // too many failures: send the plain receipt rather than none
  const fail = async (code: string): Promise<ReceiptOutcome> => {
    await releaseReceipt(payload, id, code, attempt, opts.now).catch(swallow('order', 'order', 'releaseReceipt'))
    logReceipt('attempt_failed', id, attempt, code)
    if (attempt >= RECEIPT_HARD_MAX) await flagForStaff(payload, id, 'Receipt email could not be sent automatically. Use a manual resend or contact the customer.')
    return 'retry'
  }

  try {
    // A shopper who asked for an account gets one now that the payment is confirmed (once, only with consent).
    // The result decides what happens next: a failed creation is retried, not silently turned into a guest receipt.
    if (order.accountOptIn && !order.accountOptInHandledAt) {
      let result: any
      try {
        result = await ensureConsentAccount(payload, order.id)
      } catch {
        result = { status: 'skipped', reason: 'create-failed' }
      }
      if (result.status === 'skipped' && result.reason === 'create-failed' && !fallback) return await fail('account_create_failed')
      order = await payload.findByID({ collection: 'orders', id, depth: 0 })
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

    const tpl = (await getTemplates(payload)).orderReceived
    const isAccount = Boolean(customer)

    // T26. A shopper who ticked "create an account" gets a one-time "choose your password" link in this receipt.
    // Only when everything still holds (loadSetupSubject checks it). The code is issued here, under the lease, right before
    // the one send that uses it. R1B: issuance is ADDITIVE, so a retry never cancels a link that may already be delivered.
    let setupLink = ''
    let setupTokenId: string | number | null = null
    if (!isAccount && current.customer) {
      const customerId = typeof current.customer === 'object' ? current.customer.id : current.customer
      const grant = { tokenId: 0, customerId, orderId: current.id, purpose: 'email_setup' as const }
      if (await loadSetupSubject(payload, undefined, grant)) {
        try {
          const issued = await issueSetupToken(payload, { purpose: 'email_setup', customerId, orderId: current.id, keepExisting: true, maxLive: 3 })
          setupLink = setupUrl(issued.token)
          setupTokenId = issued.tokenId
        } catch {
          // Nothing about the code is logged. Retry later rather than send a receipt that lacks the promised link.
          if (!fallback) return await fail('setup_link_failed')
          await flagForStaff(payload, id, 'The password-setup link could not be created. The shopper may need a resent link.')
        }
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
    if (!res.ok) {
      // Never delivered, so cancel it (earlier codes stay untouched). Keeps stray live codes out of the staff-resend cooldown logic.
      if (setupTokenId != null) await revokeSetupTokenById(payload, setupTokenId).catch(swallow('order', 'order', 'revokeSetupToken'))
      return await fail('send_failed')
    }
    if (await markReceiptSent(payload, id, opts.now)) {
      logReceipt('sent', id, attempt, setupLink ? 'with_setup_link' : 'plain')
      return 'sent'
    }
    // The provider accepted it but the marker could not be saved. The lease is left to expire; the sweep then sends
    // again (at-least-once). The setup link already delivered keeps working because issuance was additive.
    logReceipt('marker_failed', id, attempt)
    return 'sent_unmarked'
  } catch (e) {
    logReceipt('unexpected_error', id, attempt, e instanceof Error ? e.name : 'unknown')
    await releaseReceipt(payload, id, 'unexpected_error', attempt, opts.now).catch(swallow('order', 'order', 'releaseReceipt unexpected_error'))
    return 'error'
  }
}
