import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { getPayloadClient } from '@/lib/payload'
import { getAccountSettings } from '@/lib/accountText'
import { verifyOrderToken } from '@/lib/orderToken'
import { toCustomerOrderView } from '@/lib/orderView'
import { createAccountPath, hasActiveAccount } from '@/lib/orderLinks'
import { OrderProgress } from '@/components/OrderProgress'

export const dynamic = 'force-dynamic'
// Private page: never indexed, never cached, never sends the link on as a referrer.
export const metadata: Metadata = { title: 'Your order', robots: { index: false, follow: false }, referrer: 'no-referrer' }

type Props = { params: Promise<{ orderNumber: string }>; searchParams: Promise<{ t?: string }> }

export default async function TrackPage({ params, searchParams }: Props) {
  const [{ orderNumber }, { t }] = await Promise.all([params, searchParams])
  const payload = await getPayloadClient()
  const res = await payload.find({ collection: 'orders', where: { orderNumber: { equals: orderNumber } }, limit: 1, depth: 0 })
  const order: any = res.docs[0]
  // A wrong order number and a wrong code give the same answer.
  if (!order || !verifyOrderToken(order.orderNumber, order.linkVersion, t)) notFound()

  const s = await getAccountSettings()
  const view = toCustomerOrderView(order, s.tracking, { mask: s.general.maskPrivateLink })
  const hasAccount = hasActiveAccount(order)

  return (
    <section className="section tx">
      <OrderProgress plain view={view} t={s.tracking} contactUrl={s.general.contactUrl} contactLabel={s.general.contactLabel} />
      <div className="track-card">
        {hasAccount ? (
          <>
            <p>{s.tracking.accountExistsText}</p>
            <Link prefetch={false} className="btn btn-tx" href={`/account/orders/${encodeURIComponent(order.orderNumber)}`}>{s.tracking.loginButton}</Link>
          </>
        ) : (
          <>
            <h2>{s.tracking.createAccountTitle}</h2>
            <p>{s.tracking.createAccountText}</p>
            <Link prefetch={false} className="btn btn-tx" href={createAccountPath(order)}>{s.tracking.createAccountButton}</Link>
          </>
        )}
      </div>
    </section>
  )
}