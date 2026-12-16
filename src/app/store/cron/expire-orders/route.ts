import { timingSafeEqual } from 'node:crypto'
import { getPayloadClient } from '@/lib/payload'
import { expireStaleOrders } from '@/lib/orderFlow'
import { stripeForOrder } from '@/lib/payments/server'
import { purgeSetupTokens } from '@/lib/setupTokens'
import { retryPendingReceipts } from '@/lib/order'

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
  // Housekeeping for account setup codes that ended over a week ago (hashes only). Never affects the order result.
  await purgeSetupTokens(payload).catch(() => undefined)
  // R1B: retry paid orders whose receipt email is not confirmed sent (failed, interrupted, or never started). Never affects the expiry result.
  const receipts = await retryPendingReceipts(payload).catch(() => ({ error: true }))
  return Response.json({ ...result, receipts }, { status: result.failed ? 503 : 200, headers: { 'Cache-Control': 'no-store' } })
}
export const GET = POST