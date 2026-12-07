import { NextResponse } from 'next/server'
import Stripe from 'stripe'
import { getPayloadClient } from '@/lib/payload'
import { releaseOrderStock } from '@/lib/inventory'
import { confirmPayment, findOrderForSession } from '@/lib/orderFlow'
import { afterOrderCreated } from '@/lib/order'

export async function POST(req: Request) {
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '')
  const sig = req.headers.get('stripe-signature')
  const raw = await req.text()

  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(raw, sig || '', process.env.STRIPE_WEBHOOK_SECRET || '')
  } catch {
    return NextResponse.json({ message: 'Invalid signature' }, { status: 400 })
  }

  const type = event.type as string
  const handled = [
    'checkout.session.completed',
    'checkout.session.async_payment_succeeded',
    'checkout.session.async_payment_failed',
    'checkout.session.expired',
  ]
  if (!handled.includes(type)) return NextResponse.json({ received: true })

  const session = event.data.object as Stripe.Checkout.Session
  const payload = await getPayloadClient()
  const order = await findOrderForSession(payload, session)
  if (!order) {
    // Nothing to attach it to (for example a session from before orders were created first).
    console.warn(`Stripe session ${session.id} has no matching order`)
    return NextResponse.json({ received: true })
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
