import { timingSafeEqual } from 'node:crypto'
import { getPayloadClient } from '@/lib/payload'
import { expireStaleOrders } from '@/lib/orderFlow'
import { stripeForOrder } from '@/lib/payments/server'
import { purgeSetupTokens } from '@/lib/setupTokens'
import { runOutbox } from '@/lib/delivery'
import { purgeOld } from '@/lib/notify/core'
import { payloadNotify } from '@/lib/notify/payloadStore'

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
  // T36: the email retry runner. Same secret, same schedule; call this endpoint every 1-2 minutes. Failures here never change the order result.
  const outbox = await runOutbox(payload).catch(() => ({ error: true }))
  // T38: 90-day retention for staff notifications.
  const purged = await purgeOld(payloadNotify(payload)).catch(() => -1)
  return Response.json({ ...result, outbox, notificationsPurged: purged }, { status: result.failed ? 503 : 200, headers: { 'Cache-Control': 'no-store' } })
}
export const GET = POST