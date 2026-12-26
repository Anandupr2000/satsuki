import { timingSafeEqual } from 'node:crypto'
import { getPayloadClient } from '@/lib/payload'
import { expireStaleOrders } from '@/lib/orderFlow'
import { stripeForOrder } from '@/lib/payments/server'
import { purgeSetupTokens } from '@/lib/setupTokens'
import { runOutbox } from '@/lib/delivery'
import { runRestock } from '@/lib/restock'
import { retryPendingReceipts } from '@/lib/order'
import { flushErrorBacklog } from '@/lib/obs/store'
import { pruneEmergencyFiles } from '@/lib/emergency/prune'
import { captureError, retryRing } from '@/lib/obs/capture'
import { withCapture } from '@/lib/obs/route'
import { runSheetsDelivery, purgeOldErrors } from '@/lib/obs/worker'
import { runConfigCheck } from '@/lib/obs/config'
import { expireOverdueApprovals } from '@/lib/rbac/staffApprovals'
import { purgeOld } from '@/lib/notify/core'
import { payloadNotify } from '@/lib/notify/payloadStore'
import { checkDatabaseHealth, recordProbeFailure, refreshAlertRecipients } from '@/lib/dbHealth'

// OBS-01: a failing scheduler step is recorded (redacted), never allowed to stop the other steps.
const step = <T,>(operation: string, work: Promise<T>, fallback: unknown) => work.catch((error) => { captureError({ category: 'system', severity: 'error', module: 'cron', operation, error, context: { job: operation } }); return fallback as T })

async function handlePOST(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret) return Response.json({ error: 'Scheduler disabled' }, { status: 503 })
  const expected = Buffer.from('Bearer ' + secret)
  const actual = Buffer.from(request.headers.get('authorization') || '')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }
  // Expiry keeps running when checkout is switched off: each order is checked with its own credentials.
  // If even the database client cannot start (database unreachable at boot), record it locally and alert; nothing else can run.
  let payload: Awaited<ReturnType<typeof getPayloadClient>>
  try { payload = await getPayloadClient() } catch (error) {
    await recordProbeFailure(error)
    return Response.json({ error: 'Database unavailable', at: new Date().toISOString() }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
  // Database health probe first, so an outage or slow wake-up is recorded even if the steps below then fail. Never throws.
  const db = await checkDatabaseHealth(payload)
  // The database answers again: store anything captured while it was down (the outage itself, with its original time), which also raises the Super Admin alert.
  if (db.ok) { retryRing(); await refreshAlertRecipients(payload); await pruneEmergencyFiles(payload) }
  const result = await expireStaleOrders(payload, (order) => stripeForOrder(payload, order))
  if (result.failed) captureError({ category: 'order', severity: 'error', module: 'cron', operation: 'expire-orders', message: `${result.failed} orders could not be expired`, context: { job: 'expire-orders' } })
  // Housekeeping for account setup codes that ended over a week ago (hashes only). Never affects the order result.
  await step('setup-token-retention', purgeSetupTokens(payload), undefined)
  // Back-in-stock drafts and, when switched on, automatic sending. Before the outbox so queued mail leaves in this run.
  const restock = await step('restock', runRestock(payload), { error: true })
  // T36: the email retry runner. Same secret, same schedule; call this endpoint every 1-2 minutes. Failures here never change the order result.
  const outbox = await step('outbox', runOutbox(payload), { error: true })
  // R1B safety net: paid orders whose receipt / setup email was never confirmed sent (failed, interrupted, or not yet started).
  const receipts = await step('receipts', retryPendingReceipts(payload), { error: true })
  // T38: 90-day retention for staff notifications.
  const purged = await step('notification-retention', purgeOld(payloadNotify(payload)), -1)
  // B08: settle staff approval requests that were never reviewed / verified in time.
  // OBS-01: copy new error reports to the Google Sheet (a no-op until an admin turns it on); retention for resolved/old errors.
  await step('error-backlog', flushErrorBacklog(payload), 0)
  await step('config-check', runConfigCheck(payload), [])
  const errorReports = await step('error-report-delivery', runSheetsDelivery(payload), { error: true })
  const errorsPurged = await step('error-retention', purgeOldErrors(payload), -1)
  const approvalsExpired = await step('approvals-expiry', expireOverdueApprovals(payload), -1)
  return Response.json({ ...result, db: { ok: db.ok, ms: db.ms, slow: db.slow }, restock, outbox, receipts, notificationsPurged: purged, approvalsExpired, errorReports, errorsPurged, at: new Date().toISOString() }, { status: result.failed ? 503 : 200, headers: { 'Cache-Control': 'no-store' } })
}
export const POST = withCapture('cron', handlePOST, 'system')
export const GET = POST