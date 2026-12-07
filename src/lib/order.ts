import { findCustomerByEmail } from './customer'
import { getTemplates, sendTemplated } from './email'
import { accountOrderUrl, createAccountUrl, trackUrl } from './orderLinks'
import { inr } from './format'

import { PAID_STATES } from './inventory'

// Coalesce concurrent Stripe deliveries per order, then re-read the durable sent marker.
const pending = new Map<number, Promise<void>>()
type Options = { customerId?: string | number | null }
export function afterOrderCreated(payload: any, order: { id: number }, opts: Options = {}) {
  const existing = pending.get(order.id)
  if (existing) return existing
  const task = notifyPaid(payload, order.id, opts).finally(() => pending.delete(order.id))
  pending.set(order.id, task)
  return task
}

async function notifyPaid(payload: any, id: number, opts: Options) {
  const order = await payload.findByID({ collection: 'orders', id, depth: 0 })
  if (!PAID_STATES.includes(order.status) || order.status === 'refunded') return
  let customer: any = order.customer ? { id: order.customer } : null
  if (!customer && opts.customerId) {
    customer = await payload.findByID({ collection: 'customers', id: opts.customerId, depth: 0 }).catch(() => null)
  }
  if (!customer && order.customerEmail) {
    const c = await findCustomerByEmail(payload, order.customerEmail)
    if (c?.emailVerified) customer = c
  }
  let current = order
  if (customer && !order.customer) {
    current = await payload.update({ collection: 'orders', id: order.id, data: { customer: customer.id, customerType: 'account' } })
  }

  if (!current.customerEmail || current.orderReceivedEmailAt) return
  const tpl = (await getTemplates(payload)).orderReceived
  const isAccount = Boolean(customer)
  const vars: Record<string, string> = {
    name: current.customerName || 'there',
    orderNumber: current.orderNumber,
    total: inr(Number(current.total) || 0),
    trackingLink: trackUrl(current),
    createAccountLink: createAccountUrl(current),
    accountOrderLink: accountOrderUrl(current.orderNumber),
  }
  const res = await sendTemplated(payload, {
    to: current.customerEmail,
    kind: 'order-received',
    subject: tpl.subject,
    body: isAccount ? tpl.bodyAccount : tpl.bodyGuest,
    vars,
  })
  if (res.ok) await payload.update({ collection: 'orders', id: order.id, data: { orderReceivedEmailAt: new Date().toISOString() } })
}
