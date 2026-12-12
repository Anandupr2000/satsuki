// Direct UPI QR order steps shared by the routes and the tests (server only).
import type { Payload } from 'payload'
import { reserveAndCreateOrder } from './inventory'
import { newOrderNumber } from './orderFlow'
import { maskUtr, type ShopperDetails } from './upi'

export const MAX_UPI_ATTEMPTS = 3
const NEVER_MS = 10 * 365 * 24 * 3600_000 // far-future expiry used for "never expire"

/** Takes the stock and creates the unpaid order in one step. Total and prices are re-read from the database. */
export function createUpiOrder(
  payload: Payload,
  lines: Parameters<typeof reserveAndCreateOrder>[1],
  d: ShopperDetails,
  opts: { expiresAt: Date; customerId?: string | number | null; wantsAccount?: boolean },
) {
  return reserveAndCreateOrder(payload, lines, (items, total) => ({
    orderNumber: newOrderNumber(),
    status: 'awaiting_payment',
    paymentMethod: 'upi_qr',
    paymentProvider: 'upi_qr',
    items, total,
    stockReserved: true,
    expiresAt: opts.expiresAt.toISOString(),
    customerName: d.name, customerEmail: d.email, customerPhone: d.phone,
    shippingAddress: { line1: d.line1, line2: d.line2 || undefined, city: d.city, state: d.state, postalCode: d.postalCode, country: 'IN' },
    ...(opts.customerId ? { startedByCustomer: opts.customerId } : {}),
    ...(opts.wantsAccount ? { accountOptIn: true, accountOptInAt: new Date().toISOString() } : {}),
  }))
}

export type RecordResult =
  | { ok: true; masked: string; attemptsLeft: number }
  | { ok: false; status: number; code: string; message: string }

/** Saves the shopper's UTR and extends the hold so staff can check the bank. Never marks the order paid. */
export async function recordUpiReference(payload: Payload, order: any, utr: string, holdHours: number, requireProof = false): Promise<RecordResult> {
  if (order.paymentMethod !== 'upi_qr' || order.status !== 'awaiting_payment') return { ok: false, status: 404, code: 'not_found', message: 'This payment window has ended or the order was not found.' }
  if (requireProof && !order.upiProof) return { ok: false, status: 400, code: 'proof_required', message: 'Please add your payment screenshot first.' }
  if ((order.upiAttempts || 0) >= MAX_UPI_ATTEMPTS) return { ok: false, status: 429, code: 'too_many', message: 'Too many reference changes. Please contact us with your order number.' }
  const dup = await payload.find({ collection: 'orders', depth: 0, limit: 1, where: { and: [{ upiReference: { equals: utr } }, { id: { not_equals: order.id } }] } })
  if (dup.docs.length) return { ok: false, status: 409, code: 'reference_used', message: 'This reference was already submitted for another order. Check the number or contact us.' }
  // 0 hours = never expire automatically: the order stays reserved until staff mark it Paid or cancel it.
  const keep = holdHours <= 0 ? Date.now() + NEVER_MS : Math.max(new Date(order.expiresAt).getTime(), Date.now() + holdHours * 3600_000)
  const note = 'UPI reference submitted by the shopper: check the bank statement for this reference and the exact amount before confirming.'
  await payload.update({
    collection: 'orders', id: order.id, depth: 0, context: { stockHandled: true },
    data: {
      upiReference: utr, upiReferenceAt: new Date().toISOString(), upiAttempts: (order.upiAttempts || 0) + 1,
      expiresAt: new Date(keep).toISOString(), needsReview: true,
      reviewNote: order.reviewNote && order.reviewNote.includes(note) ? order.reviewNote : [order.reviewNote, note].filter(Boolean).join(' '),
    } as any,
  })
  return { ok: true, masked: maskUtr(utr), attemptsLeft: MAX_UPI_ATTEMPTS - ((order.upiAttempts || 0) + 1) }
}
