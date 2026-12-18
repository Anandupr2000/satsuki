import { notFound, redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { getPayloadClient } from '@/lib/payload'
import { getAccountSettings } from '@/lib/accountText'
import { getCustomer } from '@/lib/customer'
import { toCustomerOrderView } from '@/lib/orderView'
import { OrderProgress } from '@/components/OrderProgress'
import Link from 'next/link'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Your order', robots: { index: false, follow: false } }

export default async function AccountOrder({ params }: { params: Promise<{ orderNumber: string }> }) {
  const { orderNumber } = await params
  const customer = await getCustomer()
  if (!customer) redirect(`/account/login?next=${encodeURIComponent(`/account/orders/${orderNumber}`)}`)

  const payload = await getPayloadClient()
  // Order number AND owner must match; the access rule enforces it a second time.
  const { docs } = await payload.find({
    collection: 'orders',
    where: { and: [{ orderNumber: { equals: orderNumber } }, { customer: { equals: customer.id } }] },
    limit: 1,
    depth: 0,
    user: customer,
    overrideAccess: false,
  })
  const order = docs[0]
  if (!order) notFound() // someone else's order looks exactly like one that does not exist

  const s = await getAccountSettings()
  const view = toCustomerOrderView(order, s.tracking, { mask: false })
  return (
    <section className="section">
      <p><Link href="/account" className="link-button" prefetch={false}>← {s.account.title}</Link></p>
      <OrderProgress view={view} t={s.tracking} contactUrl={s.general.contactUrl} contactLabel={s.general.contactLabel} />
    </section>
  )
}