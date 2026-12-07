import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { getPayloadClient } from '@/lib/payload'
import { getAccountSettings } from '@/lib/accountText'
import { getCustomer } from '@/lib/customer'
import { verifyOrderToken } from '@/lib/orderToken'
import { RegisterForm } from '@/components/AccountForms'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Create an account', robots: { index: false, follow: false }, referrer: 'no-referrer' }

type Props = { searchParams: Promise<{ order?: string; t?: string; next?: string }> }

export default async function RegisterPage({ searchParams }: Props) {
  const q = await searchParams
  if (await getCustomer()) redirect('/account')
  const s = await getAccountSettings()

  // From the link in an order email: pre-fill name and email from the order.
  let prefill: { name?: string; email?: string; orderNumber?: string } | undefined
  let valid = false
  if (q.order && q.t) {
    const payload = await getPayloadClient()
    const res = await payload.find({ collection: 'orders', where: { orderNumber: { equals: q.order } }, limit: 1, depth: 0 })
    const o: any = res.docs[0]
    if (o && verifyOrderToken(o.orderNumber, o.linkVersion, q.t)) {
      valid = true
      prefill = { name: o.customerName || '', email: o.customerEmail, orderNumber: o.orderNumber }
    }
  }

  return (
    <section className="section auth-card">
      <h1 className="page-title">{s.register.title}</h1>
      <RegisterForm
        t={s.register}
        loginLabels={s.login}
        prefill={prefill}
        order={valid ? q.order : undefined}
        token={valid ? q.t : undefined}
      />
    </section>
  )
}