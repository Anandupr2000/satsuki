import { NextResponse } from 'next/server'
import { getPayloadClient } from '@/lib/payload'
import { getCustomer } from '@/lib/customer'
import { PENDING_COOKIE, readCookie } from '@/lib/pendingOrders'
import { resumePayment, resumeTarget } from '@/lib/resumeOrder'
import { stripeForOrder } from '@/lib/payments/server'
import { withCapture } from '@/lib/obs/route'
import { captureError } from '@/lib/obs/capture'

export const dynamic = 'force-dynamic'

// "Continue to payment" from the reminder: reopens the shopper's own unfinished Stripe payment page.
// Nothing is changed here; it only looks the payment page up and sends the shopper to it.
async function handleGET(req: Request) {
  const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin
  const go = (path: string) => NextResponse.redirect(new URL(path, origin), 303)

  const orderNumber = new URL(req.url).searchParams.get('order') || ''
  if (!/^SAT-[0-9A-Z-]{1,60}$/.test(orderNumber)) return go('/cart?payment=ended')
  try {
    const payload = await getPayloadClient()
    const customer = await getCustomer()
    const result = await resumePayment(
      payload,
      // The order's own credentials, even when new checkouts are switched off or the CMS selection has changed.
      (order) => stripeForOrder(payload, order),
      { cookieValue: readCookie(req.headers.get('cookie'), PENDING_COOKIE), customerId: customer?.id ?? null },
      orderNumber,
    )
    const target = resumeTarget(result)
    return 'external' in target ? NextResponse.redirect(target.external, 303) : go(target.path)
  } catch (e) {
    console.error('resume failed', e instanceof Error ? e.message : e)
    captureError({ category: 'checkout', severity: 'warning', module: 'resume', operation: 'resume-order', error: e })
    return go('/cart?payment=retry')
  }
}

export const GET = withCapture('resume', handleGET, 'checkout')
