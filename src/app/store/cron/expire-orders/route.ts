import { timingSafeEqual } from 'node:crypto'
import Stripe from 'stripe'
import { getPayloadClient } from '@/lib/payload'
import { expireStaleOrders } from '@/lib/orderFlow'

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return Response.json({ error: 'Scheduler disabled' }, { status: 503 })
  const expected = Buffer.from('Bearer ' + secret)
  const actual = Buffer.from(request.headers.get('authorization') || '')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) return Response.json({ error: 'Payments disabled' }, { status: 503 })
  const result = await expireStaleOrders(await getPayloadClient(), new Stripe(key))
  return Response.json(result, { status: result.failed ? 503 : 200, headers: { 'Cache-Control': 'no-store' } })
}
export const GET = POST
