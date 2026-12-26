// T37: builds customer order-status emails at SEND time (nothing private is stored in the outbox).
// Returns null when the email no longer applies, which cancels it instead of sending something wrong.
import { buildTemplated, getTemplates } from '../email'
import { restockMail } from '../restock'
import { customerEmailAllowed, shippingDetails, type CustomerEvent, CUSTOMER_EVENTS } from '../orderEvents'
import { accountOrderUrl, hasActiveAccount, trackUrl } from '../orderLinks'
import type { MailContent, Row } from './core'

const same = (a: unknown, b: unknown) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase()

export async function renderRestock(payload: any, row: Row): Promise<MailContent | null> {
  const mail = await restockMail(payload, row.ref, row.to)
  return mail && buildTemplated({ ...mail, kind: 'back-in-stock' })
}

export async function renderOrderStatus(payload: any, row: Row): Promise<MailContent | null> {
  const event = row.ref?.event as CustomerEvent
  const orderId = row.ref?.orderId as string | number
  if (!CUSTOMER_EVENTS.includes(event) || orderId == null) return null
  const order: any = await payload.findByID({ collection: 'orders', id: orderId, depth: 0 }).catch(() => null)
  if (!order) return null
  // Still a genuinely paid order (for UPI: staff confirmed it), and still the same recipient (an edited address must not
  // receive mail meant for the old one).
  if (!customerEmailAllowed(order) || !same(order.customerEmail, row.to)) return null
  const tpl = (await getTemplates(payload)).orderStatus[event]
  return buildTemplated({
    subject: tpl.subject,
    body: tpl.body,
    kind: `order-${event}`,
    vars: {
      name: order.customerName || 'there',
      orderNumber: order.orderNumber,
      // Guests get their private link; shoppers with an active account get the login-protected page.
      orderLink: hasActiveAccount(order) ? accountOrderUrl(order.orderNumber) : trackUrl(order),
      shippingDetails: event === 'shipped' ? shippingDetails(order) : '',
    },
  })
}
