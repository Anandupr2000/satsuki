import type Stripe from 'stripe'
import type { Payload } from 'payload'
import { unfinishedOrderDocs } from './pendingOrders'
import { sessionMatchesOrder } from './orderFlow'
import { captureError } from './obs/capture'

/**
 * open  - the Stripe payment page is still open: send the shopper back to it.
 * done  - Stripe says the payment went through (or is being processed): show the thank-you page.
 * ended - nothing to continue: not this shopper's order, already finished, or the payment page has closed.
 * retry - could not tell right now (no page saved yet, or Stripe did not answer): try again in a moment.
 */
export type ResumeResult = { kind: 'upi'; orderNumber: string } | { kind: 'open'; url: string } | { kind: 'done'; sessionId: string } | { kind: 'ended' } | { kind: 'retry' }

type StripeLike = { checkout: { sessions: { retrieve(id: string): Promise<Stripe.Checkout.Session> } } }
// A client, or a resolver that picks the credentials of the order's own provider/mode/account.
type StripeSource = StripeLike | ((order: any) => Promise<StripeLike | null>)

export async function resumePayment(
  payload: Payload,
  source: StripeSource,
  who: { cookieValue?: string | null; customerId?: string | number | null },
  orderNumber: string,
): Promise<ResumeResult> {
  // Only this shopper's own unfinished orders can be resumed; anything else looks the same as "ended".
  const order = (await unfinishedOrderDocs(payload, who)).find((o) => o.orderNumber === orderNumber)
  if (order?.paymentMethod === 'upi_qr') return { kind: 'upi', orderNumber: order.orderNumber } // UPI QR page: no payment provider to ask
  if (!order || order.paymentMethod !== 'stripe') return { kind: 'ended' }
  if (!order.stripeSessionId) return { kind: 'retry' }
  try {
    const stripe = typeof source === 'function' ? await source(order) : source
    if (!stripe) return { kind: 'retry' }
    const session = await stripe.checkout.sessions.retrieve(order.stripeSessionId)
    if (!sessionMatchesOrder(order, session)) return { kind: 'ended' }
    if (session.status === 'complete') return { kind: 'done', sessionId: session.id }
    if (session.status !== 'open') return { kind: 'ended' }
    if (!session.url || !session.url.startsWith('https://')) return { kind: 'retry' }
    return { kind: 'open', url: session.url }
  } catch (e) {
    console.error('resume lookup failed', e instanceof Error ? e.message : e)
    captureError({ category: 'checkout', severity: 'warning', module: 'resume-order', operation: 'lookup', error: e })
    return { kind: 'retry' }
  }
}

/** Where to send the shopper for each result: an absolute https link (Stripe) or a path on this site. */
export function resumeTarget(r: ResumeResult): { external: string } | { path: string } {
  if (r.kind === 'open') return { external: r.url }
  if (r.kind === 'upi') return { path: `/pay/upi/${encodeURIComponent(r.orderNumber)}` }
  if (r.kind === 'done') return { path: `/order-complete?session_id=${encodeURIComponent(r.sessionId)}` }
  return { path: r.kind === 'retry' ? '/cart?payment=retry' : '/cart?payment=ended' }
}