import { shopperStatusLabel } from '@/lib/orderView'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { getPayloadClient } from '@/lib/payload'
import { getAccountSettings } from '@/lib/accountText'
import { getCustomer } from '@/lib/customer'
import { inr } from '@/lib/format'
import { LogoutButton, ResendVerification } from '@/components/AccountForms'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Your account', robots: { index: false, follow: false } }

export default async function AccountPage() {
  const customer = await getCustomer()
  if (!customer) redirect('/account/login')
  const s = await getAccountSettings()
  const payload = await getPayloadClient()

  // The access rule itself limits this to the shopper's own orders (overrideAccess: false).
  const { docs } = await payload.find({
    collection: 'orders',
    where: { customer: { equals: customer.id } },
    sort: '-createdAt',
    limit: 100,
    depth: 0,
    user: customer,
    overrideAccess: false,
  })
  return (
    <section className="section">
      <div className="section-head">
        <h1 className="page-title account-title">{s.account.title}</h1>
        <LogoutButton label={s.account.logout} />
      </div>
      <p className="muted-text">{customer.name ? `${customer.name} · ` : ''}{customer.email}</p>
      {!customer.emailVerified && (
        <div className="order-notice">
          <p className="order-notice__text">{s.account.unverifiedNotice}</p>
          <ResendVerification label={s.account.resendVerification} />
        </div>
      )}

      <h2>{s.account.ordersTitle}</h2>
      {docs.length === 0 ? (
        <p className="muted-text">{s.account.noOrders}</p>
      ) : (
        <ul className="order-list">
          {docs.map((o: any) => (
            <li key={o.id} className="order-list__row">
              <div>
                <strong>{o.orderNumber}</strong>
                <span className="muted-text"> · {new Date(o.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
              </div>
              <span>{shopperStatusLabel(o.status, s.tracking)}</span>
              <span>{inr(Number(o.total) || 0)}</span>
              <Link prefetch={false} href={`/account/orders/${encodeURIComponent(o.orderNumber)}`} className="btn-outline">{s.account.viewOrder}</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}