import { inr } from './format'
import { AccountSettings } from './accountText'

// Steps a shopper sees. Packed is not a step: while an order is packed the shopper still sees "Order processed".
const FLOW = ['placed', 'paid', 'shipped', 'delivered'] as const
// Where each internal status sits in those steps. Statuses not listed here are closed (cancelled and similar).
const STAGE: Record<string, number> = { awaiting_payment: 0, paid: 1, packed: 1, shipped: 2, delivered: 3 }
const CLOSED = ['cancelled', 'refunded', 'expired', 'payment_failed']
// Statuses the shopper pages know how to describe. Anything else is shown as "placed, processing", never as paid.
const KNOWN = ['awaiting_payment', 'paid', 'packed', 'shipped', 'delivered', ...CLOSED]
type Tracking = AccountSettings['tracking']

const dots = (n: number) => '•'.repeat(Math.max(0, Math.min(n, 8)))
const maskText = (s?: string | null, keep = 3) => {
  const t = (s || '').trim()
  if (!t) return ''
  return t.length <= keep ? dots(t.length) : t.slice(0, keep) + dots(t.length - keep)
}
const maskName = (n?: string | null) => {
  const parts = (n || '').trim().split(/\s+/).filter(Boolean)
  if (parts.length <= 1) return parts[0] || ''
  return `${parts[0]} ${parts[parts.length - 1][0]}.`
}
const maskPhone = (p?: string | null) => {
  const d = (p || '').replace(/\D/g, '')
  return d.length > 2 ? `${dots(d.length - 2)}${d.slice(-2)}` : ''
}
const maskEmail = (e?: string | null) => {
  const [u, d] = (e || '').split('@')
  return u && d ? `${u[0]}•••@${d}` : ''
}
const safeUrl = (u?: string | null) => (u && /^https?:\/\//i.test(u.trim()) ? u.trim() : null)

/** The one line a shopper sees for an order's status. Used by the order page and the order list. */
export function shopperStatusLabel(status: string, t: Tracking): string {
  if (status === 'refunded') return t.statusRefunded
  if (CLOSED.includes(status)) return t.statusCancelled
  if (status === 'awaiting_payment') return t.statusProcessing
  const stage = STAGE[status]
  if (stage === undefined) return t.statusProcessing // an unknown status never leaks its raw name and never claims payment
  return [t.stepPlaced, t.stepPaid, t.stepShipped, t.stepDelivered][stage]
}

export type OrderView = ReturnType<typeof toCustomerOrderView>

/**
 * The ONLY place an order is turned into something a shopper may see.
 * Both /account/orders/<n> and /track/<n> render from this, so internal fields
 * (gateway ids, notes, history authors, link version…) can never reach a shopper page.
 */
export function toCustomerOrderView(order: any, t: Tracking, opts: { mask: boolean }) {
  const history: { status?: string; at?: string }[] = Array.isArray(order.statusHistory) ? order.statusHistory : []
  const firstAt = (st: string) => history.find((h) => h.status === st)?.at
  const status = String(order.status || 'awaiting_payment')
  const closed = CLOSED.includes(status)

  // Open orders: the step for the current status. Closed orders: the furthest step reached before closing.
  let reached = KNOWN.includes(status) ? STAGE[status] : 0 // an unknown status counts as placed, the same as the label does
  if (closed) {
    reached = 0
    for (const h of history) reached = Math.max(reached, STAGE[h.status || ''] ?? 0)
  }

  const label: Record<(typeof FLOW)[number], string> = {
    placed: t.stepPlaced,
    paid: t.stepPaid,
    shipped: t.stepShipped,
    delivered: t.stepDelivered,
  }
  const steps = FLOW.map((k, i) => ({
    key: k as string,
    label: label[k],
    done: i <= reached,
    current: !closed && i === reached,
    date: (k === 'placed' ? order.createdAt
      : firstAt(k) ||
        // A step staff skipped takes the date of the next step reached (processed -> packed, shipped -> delivered).
        (k === 'paid' ? firstAt('packed') || firstAt('shipped') || firstAt('delivered') || order.createdAt
          : k === 'shipped' ? firstAt('delivered')
          : undefined)) as string | undefined,
  }))

  // One plain line for every status. Internal wording (awaiting payment, expired, failed) is never shown.
  const statusLabel = shopperStatusLabel(status, t)

  const notice =
    status === 'refunded' ? t.refundedNotice
    : status === 'cancelled' ? t.cancelledNotice
    : status === 'expired' ? `${t.cancelledNotice} ${t.cancelledReasonExpired}`
    : status === 'payment_failed' ? `${t.cancelledNotice} ${t.cancelledReasonFailed}`
    : status === 'awaiting_payment' ? t.processingNote
    : ''

  const items: { title: string; variant: string; quantity: number; price: string; lineTotal: string }[] = (order.items || []).map((i: any) => ({
    title: i.title as string,
    variant: (i.variant || '') as string,
    quantity: Number(i.quantity) || 0,
    price: inr(Number(i.price) || 0),
    lineTotal: inr((Number(i.price) || 0) * (Number(i.quantity) || 0)),
  }))

  const a = order.shippingAddress || {}
  const m = opts.mask
  const address = {
    name: m ? maskName(order.customerName) : order.customerName || '',
    lines: [m ? maskText(a.line1, 3) : a.line1, m ? maskText(a.line2, 3) : a.line2].filter(Boolean) as string[],
    locality: [a.city, a.state, a.postalCode].filter(Boolean).join(', '),
    country: a.country || '',
    phone: m ? maskPhone(order.customerPhone) : order.customerPhone || '',
    email: m ? maskEmail(order.customerEmail) : order.customerEmail || '',
  }

  const url = safeUrl(order.trackingUrl)
  const courier =
    order.courierName || order.trackingNumber || url
      ? { name: (order.courierName || '') as string, number: (order.trackingNumber || '') as string, url }
      : null

  return {
    orderNumber: String(order.orderNumber),
    placedAt: order.createdAt as string,
    status,
    statusLabel,
    closed,
    // A closed order tells the shopper how to reach the shop; open orders keep the normal help line.
    contactPrompt: closed,
    notice,
    steps,
    items,
    total: inr(Number(order.total) || 0),
    address,
    courier,
    masked: m,
  }
}