import { toCustomerOrderView } from '@/lib/orderView'
import Link from 'next/link'
import type { Metadata } from 'next'
import { getPayloadClient } from '@/lib/payload'
import { getAccountSettings } from '@/lib/accountText'
import { trackPath, createAccountPath, accountOrderPath, hasActiveAccount, siteUrl } from '@/lib/orderLinks'
import { ClearCart } from '@/components/ClearCart'
import { CopyLink } from '@/components/CopyLink'
import { RefreshWhilePending } from '@/components/RefreshWhilePending'
import { ContactLink } from '@/components/ContactLink'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Thank you', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default async function OrderComplete({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { session_id } = await searchParams
  const { confirm: s, tracking, general } = await getAccountSettings()
  const payload = await getPayloadClient()

  let order: any = null
  if (session_id) {
    const res = await payload.find({ collection: 'orders', where: { stripeSessionId: { equals: session_id } }, limit: 1, depth: 0 })
    order = res.docs[0] || null
  }

  const view = order && toCustomerOrderView(order, tracking, { mask: true })
  if (!view || view.closed || !view.steps[1].done) {
    return (
      <section className="section empty order-done tx">
        <h1 className="page-title">{view?.statusLabel || (session_id ? tracking.statusProcessing : tracking.title)}</h1>
        {session_id && <p role="status">{view?.notice || s.processing}</p>}
        {view?.contactPrompt && <ContactLink text={tracking.cancelledContactText} label={general.contactLabel} url={general.contactUrl} />}
        {session_id && !view?.closed && <RefreshWhilePending />}
        <Link href="/shop" className="link">{s.continue}</Link>
      </section>
    )
  }

  return (
    <section className="section empty order-done tx">
      <ClearCart />
      <h1 className="page-title">{s.title}</h1>
      <p>{s.body}</p>

      {order && (
        <>
          <p><span className="muted">{s.orderNumberLabel}:</span> <strong>{order.orderNumber}</strong></p>
          {hasActiveAccount(order) ? (
            <Link className="btn" href={accountOrderPath(order.orderNumber)}>{s.viewOrder}</Link>
          ) : (
            <>
              <p>{s.linkIntro}</p>
              <CopyLink
                url={siteUrl() + trackPath(order)}
                copy={s.copy}
                copied={s.copied}
                share={s.share}
                shareText={`${s.orderNumberLabel} ${order.orderNumber}`}
              />
              <div className="order-cta">
                <h2>{s.accountTitle}</h2>
                <p>{s.accountText}</p>
                <Link className="btn-outline" href={createAccountPath(order)}>{s.accountButton}</Link>
              </div>
            </>
          )}
        </>
      )}

      <Link href="/shop" className="link">{s.continue}</Link>
    </section>
  )
}