import { NextResponse } from 'next/server'
import { getPayloadClient } from '@/lib/payload'
import { getCustomer } from '@/lib/customer'
import { PENDING_COOKIE, readCookie, unfinishedOrderDocs } from '@/lib/pendingOrders'
import { loadSettings } from '@/lib/payments/server'
import { MAX_PROOF_BYTES, saveUpiProof } from '@/lib/upiProof'
import { siteUrl } from '@/lib/orderLinks'
import { withCapture } from '@/lib/obs/route'

export const dynamic = 'force-dynamic'
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const hits = new Map<string, number[]>()
const limited = (key: string) => {
  const now = Date.now()
  const recent = (hits.get(key) || []).filter((t) => now - t < 10 * 60_000)
  if (recent.length >= 6) return true
  hits.set(key, [...recent, now])
  return false
}

// Receives the shopper's payment screenshot. It is stored privately for staff; it never marks anything paid.
async function handlePOST(req: Request) {
  const origin = req.headers.get('origin')
  if (origin && origin !== new URL(siteUrl()).origin && origin !== new URL(req.url).origin) return json({ message: 'Request not allowed.' }, 403)
  const len = Number(req.headers.get('content-length') || 0)
  if (len > MAX_PROOF_BYTES + 64 * 1024) return json({ message: 'The screenshot must be an image under 5 MB.' }, 413)
  const form = await req.formData().catch(() => null)
  const orderNumber = String(form?.get('order') ?? '')
  const file = form?.get('file')
  if (!form || !/^SAT-[0-9A-Z-]{1,60}$/.test(orderNumber) || !(file instanceof File)) return json({ message: 'Please choose an image.' }, 400)
  if (file.size > MAX_PROOF_BYTES) return json({ message: 'The screenshot must be an image under 5 MB.' }, 413)
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown'
  if (limited(`${ip}:${orderNumber}`)) return json({ message: 'Too many attempts. Please wait a few minutes.' }, 429)

  const payload = await getPayloadClient()
  const settings = await loadSettings(payload)
  if (!settings || settings.upi.proofMode === 'off') return json({ message: 'Screenshots are not needed for this order.' }, 400)
  const customer = await getCustomer()
  const order: any = (await unfinishedOrderDocs(payload, { cookieValue: readCookie(req.headers.get('cookie'), PENDING_COOKIE), customerId: customer?.id ?? null }))
    .find((o) => o.orderNumber === orderNumber)
  if (!order) return json({ message: 'This payment window has ended or the order was not found.' }, 404)
  const r = await saveUpiProof(payload, order, Buffer.from(await file.arrayBuffer()))
  return r.ok ? json({ ok: true }) : json({ message: r.message }, r.status)
}

export const POST = withCapture('upi-proof', handlePOST, 'upi')
