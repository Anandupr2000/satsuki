import Link from 'next/link'
import type { Metadata } from 'next'
import { getPayloadClient } from '@/lib/payload'
import { getAccountSettings } from '@/lib/accountText'
import { findCustomerByEmail, markVerified } from '@/lib/customer'
import { verifyExpiring } from '@/lib/orderToken'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Email confirmation', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ e?: string; x?: string }> }) {
  const { e, x } = await searchParams
  const s = await getAccountSettings()
  let ok = false
  if (e && verifyExpiring('verify', e.toLowerCase(), x)) {
    const payload = await getPayloadClient()
    const customer = await findCustomerByEmail(payload, e)
    if (customer) {
      await markVerified(payload, customer)
      ok = true
    }
  }
  return (
    <section className="section auth-card">
      <h1 className="page-title">{ok ? s.verify.successTitle : s.verify.failTitle}</h1>
      <p>{ok ? s.verify.successText : s.verify.failText}</p>
      <Link prefetch={false} href="/account" className="btn">{s.verify.continue}</Link>
    </section>
  )
}