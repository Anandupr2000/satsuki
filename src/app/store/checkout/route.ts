import { NextResponse } from 'next/server'
import Stripe from 'stripe'
import { withCapture } from '@/lib/obs/route'
import { getPayloadClient } from '@/lib/payload'
import { getCustomer } from '@/lib/customer'
import { mergeLines, releaseOrderStock, reserveAndCreateOrder } from '@/lib/inventory'
import { expireStaleOrders, holdMinutes, newOrderNumber } from '@/lib/orderFlow'
import { pendingCookie } from '@/lib/pendingOrders'
import { setupProofCookie } from '@/lib/setupProof'
import { SETUP_TTL_MS } from '@/lib/setupTokens'
import { checkoutGate } from '@/lib/payments/checkout'
import { stripeForOrder } from '@/lib/payments/server'
import { validateDetails } from '@/lib/upi'
import { createUpiOrder } from '@/lib/upiOrder'
import { captureError, swallow } from '@/lib/obs/capture'

async function handle(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { items?: { id: number; variantId?: string; quantity: number }[]; createAccount?: unknown; method?: unknown; details?: unknown }
  const payload = await getPayloadClient()
  // PAY-01 gate: master switch, readiness and the chosen method are checked FIRST, before any order, stock hold or provider call.
  const gate = await checkoutGate(payload, body?.method)
  if (!gate.ok) return NextResponse.json(gate.body, { status: gate.status, headers: { 'Cache-Control': 'no-store' } })
  if (!Array.isArray(body.items) || body.items.length === 0) {
    return NextResponse.json({ message: 'Your bag is empty.' }, { status: 400 })
  }
  const lines = mergeLines(body.items)
  if (!lines) {
    return NextResponse.json({ message: 'An item in your bag is no longer available.' }, { status: 400 })
  }

  // Read before any stock is taken, so a failure here can never leave stock held.
  // A logged-in shopper's account is linked to the order once the payment is confirmed (webhook).
  const customer = await getCustomer()
  // Explicit opt-in only: the exact value `true`, never a default, and meaningless for someone already logged in.
  const wantsAccount = body.createAccount === true && !customer

  // Give back stock held by abandoned checkouts before checking availability. Never blocks the shopper.
  await expireStaleOrders(payload, (o) => stripeForOrder(payload, o), 10).catch(() => undefined)

  // Photos for the payment page (display only; prices and stock are re-read inside the reservation).
  const display = await payload.find({
    collection: 'products',
    where: { and: [{ id: { in: lines.map((l) => l.id) } }, { status: { equals: 'published' } }] },
    depth: 1,
    limit: 50,
  })

  const origin = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
  const expiresAt = new Date(Date.now() + holdMinutes() * 60_000)

  if (gate.method === 'upi_qr') {
    // Direct UPI QR: the shopper's contact and delivery details are typed here (no payment page collects them).
    const details = validateDetails(body.details)
    if (!details.ok) return NextResponse.json({ code: 'invalid_details', message: details.message }, { status: 400 })
    const d = details.value
    const upiExpiresAt = new Date(Date.now() + gate.upi.payHoldMinutes * 60_000)
    const made = await createUpiOrder(payload, lines, d, { expiresAt: upiExpiresAt, customerId: customer?.id ?? null, wantsAccount })
    if (!made.ok) return NextResponse.json({ message: made.message }, { status: made.status })
    const res = NextResponse.json({ url: `/pay/upi/${encodeURIComponent(made.order.orderNumber)}` })
    const cookie = pendingCookie(req.headers.get('cookie'), made.order.orderNumber, upiExpiresAt.getTime(), origin.startsWith('https'))
    res.cookies.set(cookie.name, cookie.value, cookie.options)
    return res
  }
  const stripe = gate.stripe

  // Take the stock and create the order in one step. From here on the shopper's units are held.
  const reserved = await reserveAndCreateOrder(payload, lines, (items, total) => ({
    orderNumber: newOrderNumber(),
    status: 'awaiting_payment',
    paymentMethod: 'stripe',
    // Immutable: which provider, mode and credential revision this payment started with (before any session exists).
    paymentProvider: 'stripe',
    paymentMode: gate.mode,
    ...(gate.revisionId != null ? { paymentRevision: gate.revisionId } : {}),
    items,
    total,
    stockReserved: true,
    expiresAt: expiresAt.toISOString(),
    // So a logged-in shopper can be reminded on any device. This is not the order's `customer` link.
    ...(customer ? { startedByCustomer: customer.id } : {}),
    // The shopper's own request for an account. Acted on only after the payment succeeds (lib/customer.ts).
    ...(wantsAccount ? { accountOptIn: true, accountOptInAt: new Date().toISOString() } : {}),
  }))
  if (!reserved.ok) {
    return NextResponse.json({ message: reserved.message }, { status: reserved.status })
  }
  const order = reserved.order

  const photoFor = (item: any): string | undefined => {
    const p: any = display.docs.find((d) => d.id === item.product)
    const variant = (p?.variants || []).find((v: any) => String(v.id) === item.variantId)
    const photos: any[] = variant?.images?.length ? variant.images : p?.images || []
    const first = photos[0]
    return first && typeof first === 'object' && first.url && origin.startsWith('https') ? `${origin}${first.url}` : undefined
  }

  let session: Stripe.Checkout.Session
  try {
    session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: order.items.map((item: any) => {
        const image = photoFor(item)
        return {
          quantity: item.quantity,
          price_data: {
            currency: 'inr',
            unit_amount: Math.round(item.price * 100), // paise
            product_data: { name: item.variant ? `${item.title} (${item.variant})` : item.title, ...(image ? { images: [image] } : {}) },
          },
        }
      }),
      shipping_address_collection: { allowed_countries: ['IN'] },
      phone_number_collection: { enabled: true },
      client_reference_id: String(order.id),
      metadata: { orderId: String(order.id), orderNumber: order.orderNumber, customer: customer ? String(customer.id) : '' },
      ...(customer?.email ? { customer_email: customer.email } : {}),
      expires_at: Math.floor(expiresAt.getTime() / 1000),
      success_url: `${origin}/order-complete?session_id={CHECKOUT_SESSION_ID}`,
      // Coming back from Stripe without paying: the bag, with the reminder explaining the order is still held.
      cancel_url: `${origin}/cart?payment=cancelled`,
    })
  } catch (err) {
    console.error('Stripe session failed', err instanceof Error ? err.message : err)
    // Nobody can pay for this order, so give the stock back straight away.
    await releaseOrderStock(payload, order.id, { status: 'cancelled', needsReview: false }).catch(swallow('checkout', 'checkout', 'releaseOrderStock after stripe failure'))
    return NextResponse.json({ message: 'We could not start the payment. Please try again.' }, { status: 502 })
  }

  await payload
    .update({ collection: 'orders', id: order.id, data: { stripeSessionId: session.id }, context: { stockHandled: true } })
    .catch((e) => { console.error('Could not save the Stripe session id', e); captureError({ category: 'checkout', severity: 'error', module: 'checkout', operation: 'save-stripe-session-id', error: e }) })

  // This browser keeps a signed code for the unfinished order (it can be reminded to finish it).
  // Set only now that the payment page exists, so a failed start leaves nothing behind.
  const res = NextResponse.json({ url: session.url })
  const cookie = pendingCookie(req.headers.get('cookie'), order.orderNumber, expiresAt.getTime(), origin.startsWith('https'))
  res.cookies.set(cookie.name, cookie.value, cookie.options)
  // T30. Only for a shopper who ticked "create an account": this browser gets a signed proof for this one order (no personal
  // data, no setup code). Good until the payment hold ends plus the browser code's own 30 minutes. Direct UPI has no
  // thank-you page that can offer the form (staff confirm later), so it gets none.
  if (wantsAccount) {
    const proof = setupProofCookie(req.headers.get('cookie'), order.orderNumber, expiresAt.getTime() + SETUP_TTL_MS.browser_setup, origin.startsWith('https'))
    res.cookies.set(proof.name, proof.value, proof.options)
  }
  return res
}
// OBS-01: unexpected failures and 5xx answers are recorded (redacted, non-blocking); expected 4xx are not.
export const POST = withCapture('checkout', handle, 'checkout')
