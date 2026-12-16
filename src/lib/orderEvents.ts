// T37 + T38 event detection. PURE: reads a before/after pair of an order and says which notifications it implies.
// It never changes an order, a payment or stock. Called from the Orders afterChange hook, which only ever sees a real save.
import { wasPaid } from './inventory'

export type CustomerEvent = 'shipped' | 'delivered' | 'cancelled' | 'refunded'
// Deliberately NOT emailed: `paid` (the order-received receipt already is the payment notice) and `packed`
// (internal step, shown as "Order processed" on the tracking page). Expired/failed orders were never paid.
export const CUSTOMER_EVENTS: readonly CustomerEvent[] = ['shipped', 'delivered', 'cancelled', 'refunded']

/** The shopper-visible email must only exist for an order that is really paid. For UPI that means staff confirmed it manually. */
export function customerEmailAllowed(order: any): boolean {
  if (!order?.customerEmail) return false
  // Stricter than wasPaid(): a status like "shipped" alone is not evidence. Need a payment time or a real `paid` step in the history.
  if (!order.paidAt && !order.statusHistory?.some((e: any) => e.status === 'paid')) return false
  if (!wasPaid(order)) return false
  if (order.paymentMethod === 'upi_qr' && order.confirmedVia !== 'manual') return false
  return true
}

export type CustomerNotice = { event: CustomerEvent; eventId: string; to: string }
export function customerNoticeFor(before: any, after: any): CustomerNotice | null {
  if (!before || !after || before.status === after.status) return null // creation, or an unrelated edit: nothing to say
  const event = after.status as CustomerEvent
  if (!CUSTOMER_EVENTS.includes(event)) return null
  if (!customerEmailAllowed(after)) return null
  // Cancelling or refunding only matters to the shopper if the order had been paid before this change.
  if ((event === 'cancelled' || event === 'refunded') && !wasPaid(before)) return null
  // One email per order per kind: a reversed-then-repeated status never mails twice.
  return { event, eventId: `${after.id}:${event}`, to: String(after.customerEmail) }
}

export type StaffEventType = 'upi_reference_submitted' | 'upi_proof_uploaded' | 'order_needs_review'
export type StaffNotice = { type: StaffEventType; dedupeKey: string; orderId: string | number; orderNumber: string }
const idOf = (v: any) => (v && typeof v === 'object' ? v.id : v)
const tiny = (s: unknown) => { let h = 0; for (const c of String(s ?? '')) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36) }

/** Operational events for staff. These only report that something arrived; they never judge amounts or approve anything. */
export function staffNoticesFor(before: any, after: any): StaffNotice[] {
  if (!before || !after) return []
  const base = { orderId: after.id, orderNumber: String(after.orderNumber ?? '') }
  const out: StaffNotice[] = []
  if (after.paymentMethod === 'upi_qr' && after.status === 'awaiting_payment') {
    if (after.upiReference && (after.upiAttempts ?? 0) > (before.upiAttempts ?? 0)) out.push({ ...base, type: 'upi_reference_submitted', dedupeKey: `upi_reference_submitted:${after.id}:${after.upiAttempts}` })
    const proof = idOf(after.upiProof)
    if (proof && proof !== idOf(before.upiProof)) out.push({ ...base, type: 'upi_proof_uploaded', dedupeKey: `upi_proof_uploaded:${after.id}:${proof}` })
  }
  if (after.needsReview && !before.needsReview) out.push({ ...base, type: 'order_needs_review', dedupeKey: `order_needs_review:${after.id}:${tiny(after.reviewNote)}` })
  return out
}

/** Only what staff typed on the order. Nothing is guessed. */
export function shippingDetails(order: any): string {
  const lines: string[] = []
  if (order.courierName) lines.push(`Courier: ${String(order.courierName).slice(0, 80)}`)
  if (order.trackingNumber) lines.push(`Tracking number: ${String(order.trackingNumber).slice(0, 80)}`)
  if (order.trackingUrl && /^https?:\/\//i.test(String(order.trackingUrl))) lines.push(`Courier tracking page: ${String(order.trackingUrl).slice(0, 300)}`)
  return lines.length ? lines.join('\n') + '\n\n' : ''
}
