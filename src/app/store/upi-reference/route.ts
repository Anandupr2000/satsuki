import { NextResponse } from 'next/server'
import { getPayloadClient } from '@/lib/payload'
import { getCustomer } from '@/lib/customer'
import { PENDING_COOKIE, readCookie, unfinishedOrderDocs } from '@/lib/pendingOrders'
import { loadSettings } from '@/lib/payments/server'
import { parseUtr } from '@/lib/upi'
import { recordUpiReference } from '@/lib/upiOrder'
import { siteUrl } from '@/lib/orderLinks'
import { withCapture } from '@/lib/obs/route'

export const dynamic = 'force-dynamic'
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

const hits = new Map<string, number[]>()
function limited(key: string) {
  const now = Date.now()
  const recent = (hits.get(key) || []).filter((t) => now - t < 10 * 60_000)
  if (recent.length >= 12) return true
  hits.set(key, [...recent, now])
  return false
}

// The shopper types the UTR from their UPI app. This only RECORDS it and extends the hold so staff can check the bank
// statement. It never marks anything paid: a reference alone is not proof of payment.
async function handlePOST(req: Request) {
  const origin = req.headers.get('origin')
  if (origin && origin !== new URL(siteUrl()).origin && origin !== new URL(req.url).origin) return json({ message: 'Request not allowed.' }, 403)
  const body = (await req.json().catch(() => ({}))) as { order?: unknown; reference?: unknown }
  const orderNumber = typeof body.order === 'string' ? body.order : ''
  if (!/^SAT-[0-9A-Z-]{1,60}$/.test(orderNumber)) return json({ message: 'We could not find this order.' }, 404)
  const utr = parseUtr(body.reference)
  if (!utr) return json({ code: 'invalid_reference', message: 'Enter the 12-digit UPI reference number.' }, 400)
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown'
  if (limited(`${ip}:${orderNumber}`)) return json({ message: 'Too many attempts. Please wait a few minutes.' }, 429)

  const payload = await getPayloadClient()
  const customer = await getCustomer()
  // Only this shopper's own unfinished order (signed browser code, or the account that started it).
  const order: any = (await unfinishedOrderDocs(payload, { cookieValue: readCookie(req.headers.get('cookie'), PENDING_COOKIE), customerId: customer?.id ?? null }))
    .find((o) => o.orderNumber === orderNumber)
  if (!order) return json({ message: 'This payment window has ended or the order was not found.' }, 404)
  const settings = await loadSettings(payload)
  const result = await recordUpiReference(payload, order, utr, settings?.upi.verifyHoldHours ?? 24, settings?.upi.proofMode === 'required')
  if (!result.ok) return json({ code: result.code, message: result.message }, result.status)
  return json({ ok: true, masked: result.masked, attemptsLeft: result.attemptsLeft })
}

export const POST = withCapture('upi-reference', handlePOST, 'upi')
