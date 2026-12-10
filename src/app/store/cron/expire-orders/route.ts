import { timingSafeEqual } from 'node:crypto'
import { getPayloadClient } from '@/lib/payload'
import { expireStaleOrders } from '@/lib/orderFlow'
import { stripeForOrder } from '@/lib/payments/server'

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return Response.json({ error: 'Scheduler disabled' }, { status: 503 })
  const expected = Buffer.from('Bearer ' + secret)
  const actual = Buffer.from(request.headers.get('authorization') || '')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }
  // Expiry keeps running when checkout is switched off: each order is checked with its own credentials.
  const payload = await getPayloadClient()
  const result = await expireStaleOrders(payload, (order) => stripeForOrder(payload, order))
  return Response.json(result, { status: result.failed ? 503 : 200, headers: { 'Cache-Control': 'no-store' } })
}
export const GET = POST
