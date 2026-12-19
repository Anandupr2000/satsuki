import type { Payload } from 'payload'
import { atomic } from './inventory'
import { checkPassword } from './rbac/passwordPolicy'
import { consumeSetupTokenIn, issueSetupToken, loadSetupSubject, revokeSetupTokensIn } from './setupTokens'
import { hasSetupProof } from './setupProof'
import { captureError } from './obs/capture'

// T27 / T31. Choosing a password on the thank-you page, in the browser that started the checkout.
// Differences from the emailed link (T25), all deliberate:
//  - it needs the browser proof cookie (T30) as well as the one-time code, so the code alone is not enough;
//  - it NEVER marks the email as verified (nothing has proved the mailbox yet);
//  - it never links the shopper's other, older orders: only this purchase is in the account until the email is verified;
//  - it never signs anyone in.

const idOf = (v: any) => (v && typeof v === 'object' ? v.id : v)

export type BrowserOffer =
  | { kind: 'none' }
  | { kind: 'pending' } // paid, consent given, account not made yet
  | { kind: 'email' } // account waits for a password, but this browser holds no proof: the emailed link is the way
  | { kind: 'form'; token: string }

/**
 * What the thank-you page may show for this (paid, confirmed) order. Issues a one-time browser code ONLY when the order
 * is eligible AND this browser holds a genuine proof for it. Server use only; the code goes nowhere but the form.
 */
export async function browserSetupOffer(payload: Payload, order: any, cookieValue: string | null | undefined): Promise<BrowserOffer> {
  if (!order?.accountOptIn) return { kind: 'none' }
  if (order.customerType === 'account') return { kind: 'none' }
  if (!order.accountOptInHandledAt) return { kind: 'pending' }
  const customerId = idOf(order.customer)
  if (!customerId) return { kind: 'none' } // consent handled but no new account (an existing account owns this email)
  try {
    const subject = await loadSetupSubject(payload, undefined, { tokenId: 0, customerId, orderId: order.id, purpose: 'browser_setup' })
    if (!subject) return { kind: 'none' }
    if (!hasSetupProof(cookieValue, order.orderNumber)) return { kind: 'email' }
    const { token } = await issueSetupToken(payload, { purpose: 'browser_setup', customerId, orderId: order.id })
    return { kind: 'form', token }
  } catch (e) {
    console.error('Browser setup offer failed', e instanceof Error ? e.message : 'unknown error') // never the code
    captureError({ category: 'auth', severity: 'warning', module: 'browser-setup', operation: 'offer', message: `Browser setup offer failed: ${e instanceof Error ? e.name : 'unknown'}` })
    return { kind: 'email' }
  }
}

class Refused extends Error {}
class Weak extends Error {}

export type Activation =
  | { ok: true; orderNumber: string }
  | { ok: false; reason: 'invalid' | 'weak' | 'error'; message?: string }

/**
 * Re-checks everything (nothing from the page is trusted) in ONE transaction: the code is used and the account
 * activated together, or neither happens (a refusal rolls the code back unused).
 */
export async function activateBrowserSetup(
  payload: Payload,
  input: { token: string; password: string; cookieValue: string | null | undefined },
): Promise<Activation> {
  let orderNumber: string | null = null
  try {
    const done = await atomic(payload, async (req) => {
      const grant = await consumeSetupTokenIn(payload, req, 'browser_setup', input.token)
      if (!grant) return false
      const subject = await loadSetupSubject(payload, req, grant)
      if (!subject) throw new Refused()
      const { customer, order } = subject
      // The proof must be for THIS code's order. A code from one browser/order never activates another account.
      if (!hasSetupProof(input.cookieValue, order.orderNumber)) throw new Refused()
      const again = await checkPassword(input.password, { email: customer.email, name: customer.name })
      if (!again.ok) throw new Weak(again.problems.join(' '))
      // Every call carries `req` (one transaction) and stockHandled (the Orders hooks must not take the lock again).
      await payload.update({
        collection: 'customers', id: customer.id, req, depth: 0, context: { stockHandled: true },
        data: { password: input.password, passwordSet: true, setupCompletedAt: new Date().toISOString() }, // emailVerified untouched
      })
      await payload.update({
        collection: 'orders', id: order.id, req, depth: 0, context: { stockHandled: true },
        data: { customerType: 'account', linkVersion: (order.linkVersion ?? 1) + 1 },
      })
      await revokeSetupTokensIn(payload, req, { customerId: customer.id })
      orderNumber = order.orderNumber
      return true
    })
    return done && orderNumber ? { ok: true, orderNumber } : { ok: false, reason: 'invalid' }
  } catch (e) {
    if (e instanceof Refused) return { ok: false, reason: 'invalid' }
    if (e instanceof Weak) return { ok: false, reason: 'weak', message: e.message }
    console.error('Browser account setup failed') // nothing from the request is logged: no password, no code
    captureError({ category: 'auth', severity: 'error', module: 'browser-setup', operation: 'account-setup', message: `Browser account setup failed: ${e instanceof Error ? e.name : 'unknown'}` })
    return { ok: false, reason: 'error' }
  }
}