import type { Payload } from 'payload'
import { signExpiring, verifyExpiring } from './orderToken'

// Unfinished orders. When a shopper starts a payment, this browser keeps a small signed code for that
// order, so it can later be reminded to finish. The code is only good for that one order and stops
// working when the hold on the stock ends. Nothing personal is kept in it.
export const PENDING_COOKIE = 'satsuki-pending'
export const MAX_PENDING = 5
const PURPOSE = 'pending-order'

type Entry = { orderNumber: string; token: string }

const SAFE_ORDER_NUMBER = /^SAT-[0-9A-Z-]{1,60}$/

/** Read the codes held in the cookie, keeping only the ones that are genuine and still in time. */
export function parsePending(value?: string | null): Entry[] {
  if (!value) return []
  const out: Entry[] = []
  for (const part of value.split('~').slice(0, 20)) {
    const i = part.indexOf(':')
    if (i < 1) continue
    const orderNumber = part.slice(0, i)
    const token = part.slice(i + 1)
    if (!SAFE_ORDER_NUMBER.test(orderNumber)) continue
    if (verifyExpiring(PURPOSE, orderNumber, token)) out.push({ orderNumber, token })
  }
  return out
}

/** The order numbers this browser may ask about (genuine, unexpired codes only). */
export const pendingOrderNumbers = (value?: string | null) => parsePending(value).map((e) => e.orderNumber)

/** Add a new order to the list, drop dead codes, keep only the newest few. Returns the new cookie value. */
export function addPending(value: string | null | undefined, orderNumber: string, expiresAtMs: number) {
  const ttl = Math.max(0, expiresAtMs - Date.now())
  const kept = parsePending(value).filter((e) => e.orderNumber !== orderNumber)
  kept.push({ orderNumber, token: signExpiring(PURPOSE, orderNumber, ttl) })
  return kept
    .slice(-MAX_PENDING)
    .map((e) => `${e.orderNumber}:${e.token}`)
    .join('~')
}

/** Pull one cookie out of a Cookie request header. */
export function readCookie(header: string | null | undefined, name: string) {
  if (!header) return null
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) {
      const raw = part.slice(i + 1).trim()
      // Next.js stores the value URL-encoded (":" becomes "%3A"); cookies().get() decodes it, a raw header does not.
      try { return decodeURIComponent(raw) } catch { return raw }
    }
  }
  return null
}

/** Everything the checkout needs to set the cookie on its response. */
export function pendingCookie(existingHeader: string | null | undefined, orderNumber: string, expiresAtMs: number, secure: boolean) {
  const value = addPending(readCookie(existingHeader, PENDING_COOKIE), orderNumber, expiresAtMs)
  return {
    name: PENDING_COOKIE,
    value,
    options: {
      httpOnly: true,
      sameSite: 'lax' as const,
      secure,
      path: '/',
      maxAge: Math.max(60, Math.ceil((expiresAtMs - Date.now()) / 1000) + 60),
    },
  }
}

export type UnfinishedOrder = { orderNumber: string; expiresAt: string; secondsLeft: number; resumable: boolean }

/**
 * The orders this shopper started paying for and has not finished, newest first. An order counts when it
 * is still awaiting payment, still holding its stock and not past its hold time, and either this browser
 * holds a genuine code for it or the logged-in shopper's account started it.
 * Server use only: these are whole order records.
 */
export async function unfinishedOrderDocs(
  payload: Payload,
  who: { cookieValue?: string | null; customerId?: string | number | null },
): Promise<any[]> {
  const or: any[] = []
  const numbers = pendingOrderNumbers(who.cookieValue)
  if (numbers.length) or.push({ orderNumber: { in: numbers } })
  if (who.customerId) or.push({ startedByCustomer: { equals: who.customerId } })
  if (!or.length) return []

  const { docs } = await payload.find({
    collection: 'orders',
    depth: 0,
    limit: 20,
    sort: '-createdAt',
    where: {
      and: [
        { status: { equals: 'awaiting_payment' } },
        { stockReserved: { equals: true } },
        { expiresAt: { greater_than: new Date().toISOString() } },
        { or },
      ],
    } as any,
  })
  return docs.slice(0, MAX_PENDING)
}

/**
 * What the shopper's browser may be told about its unfinished orders: the order number, when the hold ends,
 * the seconds left and whether the payment page can be reopened. Never personal details.
 */
export async function findUnfinishedOrders(
  payload: Payload,
  who: { cookieValue?: string | null; customerId?: string | number | null },
): Promise<UnfinishedOrder[]> {
  const now = Date.now()
  return (await unfinishedOrderDocs(payload, who)).map((o: any) => ({
    orderNumber: o.orderNumber as string,
    expiresAt: new Date(o.expiresAt).toISOString(),
    secondsLeft: Math.max(0, Math.floor((new Date(o.expiresAt).getTime() - now) / 1000)),
    resumable: o.paymentMethod === 'upi_qr' || (o.paymentMethod === 'stripe' && Boolean(o.stripeSessionId)),
  }))
}