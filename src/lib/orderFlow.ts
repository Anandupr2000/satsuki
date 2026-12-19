import { randomBytes } from 'node:crypto'
import type Stripe from 'stripe'
import type { Payload } from 'payload'
import { atomic, lockRows, releaseOrderStock, retakeStock, wasPaid, withStockLock } from './inventory'
import { captureError } from './obs/capture'
export { PAID_STATES } from './inventory'

type Session = Stripe.Checkout.Session
export const newOrderNumber = () => 'SAT-' + Date.now() + '-' + randomBytes(5).toString('hex').toUpperCase()
export function holdMinutes() {
  const n = Number(process.env.ORDER_HOLD_MINUTES || 35)
  return Number.isInteger(n) ? Math.min(1440, Math.max(31, n)) : 35
}

function matches(order: any, session: Session) {
  if (order.paymentMethod !== 'stripe' || !session.id) return false
  if (order.stripeSessionId && order.stripeSessionId !== session.id) return false
  if (session.metadata?.orderNumber && session.metadata.orderNumber !== order.orderNumber) return false
  if (session.client_reference_id && session.client_reference_id !== String(order.id)) return false
  return session.metadata?.orderId ? session.metadata.orderId === String(order.id) : order.stripeSessionId === session.id
}

// Does this Stripe session belong to this order? (shared with the resume route)
export const sessionMatchesOrder = matches

export async function findOrderForSession(payload: Payload, session: Session) {
  const id = session.metadata?.orderId
  if (id && !/^[1-9]\d*$/.test(id)) return null
  const { docs } = await payload.find({ collection: 'orders', depth: 0, limit: 1,
    where: id ? { id: { equals: Number(id) } } : { stripeSessionId: { equals: session.id } } })
  return docs[0] && matches(docs[0], session) ? docs[0] : null
}

export function confirmPayment(payload: Payload, id: number, session: Session) {
  return atomic(payload, async req => {
    const order: any = await payload.findByID({ collection: 'orders', id, depth: 0, req })
    if (!matches(order, session) || session.payment_status !== 'paid') return 'ignored'
    if (wasPaid(order)) return 'already'
    const notes: string[] = []
    const email = session.customer_details?.email || session.customer_email
    if (!email) notes.push('Missing customer email.')
    if (session.currency !== 'inr' || session.amount_total !== Math.round(order.total * 100)) notes.push('Payment amount or currency mismatch.')
    const reserved = order.stockReserved || await retakeStock(payload, order, req)
    if (!reserved) notes.push('Late payment. Stock unavailable, check fulfilment before shipping.')
    if (order.status === 'cancelled') notes.push('Payment arrived after cancellation.')
    const shipping = session.shipping_details
    const address = shipping?.address ?? session.customer_details?.address
    const intent = session.payment_intent
    const now = new Date().toISOString()
    const data = {
      status: 'paid' as const, paidAt: now, amountPaid: (session.amount_total ?? 0) / 100,
      confirmedVia: 'automatic' as const, confirmedAt: now,
      stripeSessionId: session.id, stripePaymentIntentId: typeof intent === 'string' ? intent : intent?.id,
      paymentResponse: JSON.parse(JSON.stringify(session)), stockReserved: reserved,
      ...(notes.length ? { needsReview: true, reviewNote: [order.reviewNote, ...notes].filter(Boolean).join(' ') } : {}),
      customerEmail: email || undefined, customerName: shipping?.name ?? session.customer_details?.name,
      customerPhone: session.customer_details?.phone,
      shippingAddress: address && { line1: address.line1, line2: address.line2, city: address.city,
        state: address.state, postalCode: address.postal_code, country: address.country },
    }
    await payload.update({ collection: 'orders', id, depth: 0, req, context: { stockHandled: true }, data: { ...data, shippingAddress: data.shippingAddress || undefined } })
    return 'paid'
  })
}

// Statuses a person can choose in the admin that mean "the money has been received" (shared with the admin screen).
export { MANUAL_PAID } from './manualConfirmRule'

/**
 * Staff set an order that was never paid to Paid (or later) by hand. This returns the extra fields to
 * save with that change, doing the same steps as the automatic path: take the stock again if the hold
 * had been given back, fill in the paid time and amount, and record who confirmed it and when.
 * Safe to call once per order: the caller only uses it while the order was never paid.
 */
export async function manualConfirmation(payload: Payload, order: any, req: any) {
  const notes: string[] = []
  // B04C: two staff confirming at once must not both take stock again. Lock the order, then trust its current state.
  if (req?.transactionID != null) {
    await lockRows(payload, req, 'orders', [order.id])
    const fresh: any = await payload.findByID({ collection: 'orders', id: order.id, depth: 0, req }).catch(() => null)
    if (fresh) order = { ...order, stockReserved: fresh.stockReserved }
  }
  let reserved = Boolean(order.stockReserved)
  if (!reserved) {
    reserved = await withStockLock(() => retakeStock(payload, order, req))
    if (!reserved) notes.push('Confirmed by hand. Stock unavailable, check fulfilment before shipping.')
  }
  if (!order.stripePaymentIntentId && !order.paymentResponse && !order.upiReference) notes.push('Confirmed by hand. No payment-provider record on this order.')
  if (order.status === 'cancelled') notes.push('Confirmed by hand after the order was cancelled.')
  const now = new Date().toISOString()
  return {
    paidAt: order.paidAt || now,
    amountPaid: order.amountPaid ?? order.total,
    stockReserved: reserved,
    confirmedVia: 'manual' as const,
    confirmedBy: req.user?.id,
    confirmedAt: now,
    ...(notes.length ? { needsReview: true, reviewNote: [order.reviewNote, ...notes].filter(Boolean).join(' ') } : {}),
  }
}

// Do not release a hold while Stripe still accepts payment or a delayed method is pending.
// One Stripe client for every order (tests, simple callers) or a resolver that picks the credentials of each order's
// own provider/mode/account. The resolver form is what the app uses, so a settings change never reroutes old orders.
export type StripeSource = Stripe | ((order: any) => Promise<Stripe | null>)

export async function expireStaleOrders(payload: Payload, source: StripeSource, limit = 100) {
  const { docs } = await payload.find({ collection: 'orders', depth: 0, limit, sort: 'expiresAt',
    where: { and: [{ status: { equals: 'awaiting_payment' } }, { stockReserved: { equals: true } },
      { paymentMethod: { in: ['stripe', 'upi_qr'] } }, { expiresAt: { less_than_equal: new Date().toISOString() } }] } })
  let expired = 0, failed = 0
  for (const order of docs) {
    try {
      if (order.stripeSessionId) {
        const stripe = typeof source === 'function' ? await source(order) : source
        if (!stripe) throw new Error('No payment credentials available for this order')
        let session = await stripe.checkout.sessions.retrieve(order.stripeSessionId)
        if (!matches(order, session) || session.payment_status !== 'unpaid') continue
        if (session.status === 'open') session = await stripe.checkout.sessions.expire(session.id)
        if (session.status !== 'expired' || session.payment_status !== 'unpaid') continue
      }
      // A UPI order that expires after the shopper submitted a reference may still have been paid: flag it for review.
      if (await releaseOrderStock(payload, order.id, { status: 'expired', ...(order.upiReference ? { needsReview: true } : {}) })) expired++
    } catch (error) {
      failed++
      console.error('Expiry failed for order', order.id, error instanceof Error ? error.message : 'Unknown error')
      captureError({ category: 'order', severity: 'error', module: 'order-flow', operation: 'expire-order', error, context: { orderId: order.id } })
    }
  }
  return { checked: docs.length, expired, failed }
}