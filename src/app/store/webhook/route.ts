import { NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { withCapture } from '@/lib/obs/route'
import { getPayloadClient } from '@/lib/payload'
import { releaseOrderStock } from '@/lib/inventory'
import { confirmPayment, findOrderForSession } from '@/lib/orderFlow'
import { afterOrderCreated } from '@/lib/order'
import { orderScopeAllows, verifyStripeWebhook } from '@/lib/payments/server'

async function handle(req: Request) {
  const sig = req.headers.get('stripe-signature')
  const raw = await req.text()
  const payload = await getPayloadClient()

  // The signature is checked on the raw body against every non-retired signing secret. Only the verified
  // secret says which mode/account this event belongs to; nothing in the unsigned body picks credentials.
  const verified = await verifyStripeWebhook(payload, raw, sig).catch(() => null)
  if (!verified) return NextResponse.json({ message: 'Invalid signature' }, { status: 400 })
  const { event, candidate } = verified

  const type = event.type as string
  const handled = [
    'checkout.session.completed',
    'checkout.session.async_payment_succeeded',
    'checkout.session.async_payment_failed',
    'checkout.session.expired',
  ]
  if (!handled.includes(type)) return NextResponse.json({ received: true })

  const session = event.data.object as Stripe.Checkout.Session
  const order = await findOrderForSession(payload, session)
  if (!order) {
    // Nothing to attach it to (for example a session from before orders were created first).
    console.warn(`Stripe session ${session.id} has no matching order`)
    return NextResponse.json({ received: true })
  }

  // Same provider, mode and account as the order started with (or the very same credential revision).
  if (!(await orderScopeAllows(payload, order, candidate))) {
    console.warn(`Stripe session ${session.id} rejected: credential scope mismatch`)
    return NextResponse.json({ message: 'Mismatched payment account' }, { status: 400 })
  }
  if (typeof session.livemode === 'boolean' && session.livemode !== (candidate.mode === 'live')) {
    return NextResponse.json({ message: 'Mismatched payment mode' }, { status: 400 })
  }

  if (type === 'checkout.session.completed' || type === 'checkout.session.async_payment_succeeded') {
    // 'completed' can arrive before a delayed payment method has actually paid.
    if (session.payment_status === 'paid' || session.payment_status === 'no_payment_required') {
      const result = await confirmPayment(payload, order.id, session)
      // Only a paid order is linked to an account and gets the order-received email. Never an unpaid one.
      // Runs again on a repeat delivery of the event, which is safe (the email is sent once per order).
      if (result === 'paid' || result === 'already') {
        const paidOrder = await payload.findByID({ collection: 'orders', id: order.id, depth: 0 }).catch(() => null)
        if (paidOrder) await afterOrderCreated(payload, paidOrder, { customerId: session.metadata?.customer || null })
      }
    }
  } else if (type === 'checkout.session.expired') {
    await releaseOrderStock(payload, order.id, { status: 'expired' })
  } else if (type === 'checkout.session.async_payment_failed') {
    await releaseOrderStock(payload, order.id, { status: 'payment_failed' })
  }

  return NextResponse.json({ received: true })
}

// OBS-01: unexpected failures and 5xx answers are recorded (redacted, non-blocking); expected 4xx are not.
export const POST = withCapture('stripe-webhook', handle, 'payment')
