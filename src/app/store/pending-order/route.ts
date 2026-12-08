import { NextResponse } from 'next/server'
import { getPayloadClient } from '@/lib/payload'
import { getCustomer } from '@/lib/customer'
import { PENDING_COOKIE, findUnfinishedOrders, readCookie } from '@/lib/pendingOrders'

export const dynamic = 'force-dynamic'

// The shopper's unfinished orders, for the "finish your order" reminder. It answers only for the genuine
// codes this browser holds and for the logged-in shopper's own account, and returns no personal details.
export async function GET(req: Request) {
  const headers = { 'Cache-Control': 'no-store' }
  try {
    const payload = await getPayloadClient()
    const customer = await getCustomer()
    const orders = await findUnfinishedOrders(payload, {
      cookieValue: readCookie(req.headers.get('cookie'), PENDING_COOKIE),
      customerId: customer?.id ?? null,
    })
    return NextResponse.json({ orders }, { headers })
  } catch (e) {
    console.error('pending-order lookup failed', e instanceof Error ? e.message : e)
    return NextResponse.json({ orders: [] }, { headers }) // never break a page over a reminder
  }
}