// Orders afterChange hook (T37 + T38). Runs only after a real save. It only RECORDS events:
//  - customer emails go into the outbox (sent later by the scheduler, retried, never inline),
//  - staff notifications go into the notification centre.
// It never reads or changes payment, stock or status, and an error here can never fail the order save.
// With `req` passed through, the new rows are written in the SAME database transaction as the order change.
import { enqueue, redact } from './delivery/core'
import { payloadOutbox } from './delivery/payloadStore'
import { customerNoticeFor, staffNoticesFor } from './orderEvents'
import { notify } from './notify/core'
import { payloadNotify } from './notify/payloadStore'
import { captureError } from './obs/capture'

export async function recordOrderEvents({ doc, previousDoc, operation, req }: any) {
  if (operation !== 'update' || !previousDoc) return doc
  try {
    const notice = customerNoticeFor(previousDoc, doc)
    if (notice) await enqueue(payloadOutbox(req.payload), { kind: 'order-status', eventId: notice.eventId, to: notice.to, ref: { orderId: doc.id, event: notice.event } }, { req })
    for (const s of staffNoticesFor(previousDoc, doc)) await notify(payloadNotify(req.payload), { type: s.type, dedupeKey: s.dedupeKey, orderId: s.orderId, orderNumber: s.orderNumber }, { req })
  } catch (e) {
    console.error('Order event not recorded:', redact(e))
    captureError({ category: 'order', severity: 'error', module: 'order-notify', operation: 'record-event', error: e })
  }
  return doc
}
