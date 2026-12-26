import { captureError } from '../obs/capture'
// T36 entry points. One outbox, one runner. Used by T37 (customer order emails) and feeds T38 (staff alert on failure).
import { enqueue, processDue, redact, type Config, type Row, type SendResult, type Summary } from './core'
import { payloadOutbox } from './payloadStore'
import { renderOrderStatus, renderRestock } from './renderers'
import { sendEmail } from '../email'
import { notify } from '../notify/core'
import { payloadNotify } from '../notify/payloadStore'

/** Adds an email to the outbox (idempotent). Pass `{ req }` from inside a hook to share the business change's transaction. */
export const queueEmail = (payload: any, input: { kind: string; eventId: string; to: string; ref: Record<string, unknown> }, ctx?: { req?: any }) =>
  enqueue(payloadOutbox(payload), input, ctx)

const RENDER: Record<string, (payload: any, row: Row) => Promise<import('./core').MailContent | null>> = {
  'order-status': renderOrderStatus,
  'back-in-stock': renderRestock,
}

/** One pass of the worker. Safe to call at any time and from several places: rows are claimed with a lease. */
export async function runOutbox(payload: any, cfg?: Partial<Config>): Promise<Summary> {
  return processDue({
    store: payloadOutbox(payload),
    cfg,
    render: async (row) => { const f = RENDER[row.kind]; if (!f) throw new Error(`No renderer for "${row.kind}"`); return f(payload, row) },
    send: async (to, mail, row): Promise<SendResult> => {
      const res = await sendEmail(payload, { to, kind: row.kind, ...mail })
      return res.ok ? { ok: true } : { ok: false, error: res.error || 'Unknown error', failure: res.failure ?? 'transient' }
    },
    onTerminal: async (row, state) => {
      // OBS-01: an email that gave up is an operational failure (kind and state only; the recipient and text are never copied).
      captureError({ category: 'email', severity: 'error', module: 'email-outbox', operation: String(row.kind || 'email'), message: `Email ${state}: ${row.lastFailure ?? 'unknown'}`, context: { kind: String(row.kind || ''), orderId: row.ref?.orderId as any } })
      // T38: tell staff that an email gave up. Never changes the order. The recipient address is not copied.
      await notify(payloadNotify(payload), { type: 'email_delivery_failed', dedupeKey: `email_delivery_failed:${row.id}`, orderId: row.ref?.orderId as any, meta: { emailKind: row.kind, state } })
    },
    log: (line) => console.error('[outbox]', redact(line)),
  })
}
