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
import styles from '@/components/PayUpi.module.css'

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
  const svg = live ? await QRCode.toString(uri, { type: 'svg', errorCorrectionLevel: 'M', margin: 1, width: 280 }) : ''
  const ends = new Date(order.expiresAt)

  const forever = ends.getTime() - Date.now() > 3 * 365 * 24 * 3600_000
  const amount = inr(Number(order.total))

  return (
    <section className="section tx">
      <header className={styles.head}>
        <h1>{t.heading}</h1>
        <p className={styles.order}>Order {order.orderNumber}</p>
      </header>
      <div className={styles.layout}>
        <div className={`${styles.card} ${styles.qrCard}`}>
          <p className={styles.amountLabel}>Amount to pay</p>
          <p className={styles.amount}>{amount}</p>
          {live ? (
            <>
              {/* The SVG is produced by the QR library from our own UPI link; it contains drawing paths only. */}
              <div className={styles.qrBox} role="img" aria-label={`UPI QR code for ${amount}`} dangerouslySetInnerHTML={{ __html: svg }} />
              <a className="btn wide" href={uri}>{t.openAppLabel}</a>
              <p className={styles.payee}>Pay to <strong>{settings.upi.payeeName}</strong><br />{settings.upi.upiId}</p>
            </>
          ) : (
            <p className="muted">The QR is not available right now. If you already paid, send your reference below.</p>
          )}
          {!forever && <p className={styles.hold}>Items held until {ends.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })} IST</p>}
        </div>

        <div>
          <ol className={`${styles.steps}`} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {live && (
              <li className={styles.step}>
                <span className={styles.num} aria-hidden="true">1</span>
                <div>
                  <h2>Pay with any UPI app</h2>
                  <p>{t.scanHelp}</p>
                  <p>Do not change the amount.</p>
                  {settings.upi.instructions && <p className={styles.note}>{settings.upi.instructions}</p>}
                </div>
              </li>
            )}
            <li className={styles.step}>
              <span className={styles.num} aria-hidden="true">{live ? 2 : 1}</span>
              <div>
                <h2>Send us the payment reference</h2>
                <UpiReferenceForm orderNumber={order.orderNumber} text={t} initialMasked={order.upiReference ? maskUtr(String(order.upiReference)) : null} proofMode={settings.upi.proofMode} hasProof={Boolean(order.upiProof)} />
              </div>
            </li>
          </ol>
          <div className={`${styles.card} ${styles.track}`}>
            <h2>Follow your order</h2>
            <p>Keep this private link. It shows the status of your order.</p>
            <CopyLink url={siteUrl() + trackPath(order)} copy="Copy link" copied="Copied" share="Share" shareText={`Order ${order.orderNumber}`} />
          </div>
        </div>
      </div>
    </section>
  )
}
