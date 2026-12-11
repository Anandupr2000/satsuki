import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import QRCode from 'qrcode'
import { getPayloadClient } from '@/lib/payload'
import { getCustomer } from '@/lib/customer'
import { PENDING_COOKIE, unfinishedOrderDocs } from '@/lib/pendingOrders'
import { loadSettings } from '@/lib/payments/server'
import { normalizeSettings } from '@/lib/payments/model'
import { buildUpiUri, maskUtr } from '@/lib/upi'
import { inr } from '@/lib/format'
import { trackPath, siteUrl } from '@/lib/orderLinks'
import { CopyLink } from '@/components/CopyLink'
import { UpiReferenceForm } from '@/components/UpiReferenceForm'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Pay with UPI', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default async function UpiPay({ params }: { params: Promise<{ orderNumber: string }> }) {
  const { orderNumber } = await params
  const payload = await getPayloadClient()
  const customer = await getCustomer()
  const jar = await cookies()
  // Same ownership proof as "continue to payment": a signed code held by this browser, or the account that started the order.
  const order: any = /^SAT-[0-9A-Z-]{1,60}$/.test(orderNumber)
    ? (await unfinishedOrderDocs(payload, { cookieValue: jar.get(PENDING_COOKIE)?.value ?? null, customerId: customer?.id ?? null })).find((o) => o.orderNumber === orderNumber)
    : null
  if (!order || order.paymentMethod !== 'upi_qr') redirect('/cart?payment=ended')

  const loaded = await loadSettings(payload)
  const settings = loaded ?? normalizeSettings({})
  // Payments off or the method switched off: the QR is not shown. A shopper who already sent a reference still sees its status.
  const live = Boolean(loaded && loaded.paymentsEnabled && loaded.upi.enabled && loaded.upi.upiId)
  if (!live && !order.upiReference) redirect('/cart?payment=retry')
  const t = settings.upiPage
  const uri = live ? buildUpiUri({ upiId: settings.upi.upiId, payeeName: settings.upi.payeeName, amount: Number(order.total), orderNumber: order.orderNumber }) : ''
  const svg = live ? await QRCode.toString(uri, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, width: 280 }) : ''
  const ends = new Date(order.expiresAt)

  return (
    <section className="section order-done">
      <h1 className="page-title">{t.heading}</h1>
      <p><span className="muted">Order</span> <strong>{order.orderNumber}</strong></p>
      <p><span className="muted">Amount to pay</span> <strong>{inr(Number(order.total))}</strong></p>
      {live && (<>
      <p className="muted">{t.scanHelp}</p>
      {/* The SVG is produced by the QR library from our own UPI link; it contains drawing paths only. */}
      <div role="img" aria-label={`UPI QR code for ${inr(Number(order.total))}`} style={{ maxWidth: 280, background: '#fff', padding: 8 }} dangerouslySetInnerHTML={{ __html: svg }} />
      <p><a className="btn-outline" href={uri}>{t.openAppLabel}</a></p>
      <p className="muted">Pay to <strong>{settings.upi.payeeName}</strong> ({settings.upi.upiId}). Do not change the amount.</p>
      {settings.upi.instructions && <p>{settings.upi.instructions}</p>}
      </>)}
      {ends.getTime() - Date.now() < 3 * 365 * 24 * 3600_000 && (
        <p className="muted">Your items are held until {ends.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })} (IST).</p>
      )}
      <UpiReferenceForm
        orderNumber={order.orderNumber}
        text={t}
        initialMasked={order.upiReference ? maskUtr(String(order.upiReference)) : null}
      />
      <p className="muted">Keep this private link to follow your order:</p>
      <CopyLink url={siteUrl() + trackPath(order)} copy="Copy link" copied="Copied" share="Share" shareText={`Order ${order.orderNumber}`} />
    </section>
  )
}
