import type { Metadata } from 'next'
import { getAccountSettings } from '@/lib/accountText'
import { ForgotForm } from '@/components/AccountForms'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Forgot your password?', robots: { index: false, follow: false } }

export default async function ForgotPage() {
  const s = await getAccountSettings()
  return (
    <section className="section auth-card">
      <h1 className="page-title">{s.forgot.title}</h1>
      <ForgotForm t={s.forgot} />
    </section>
  )
}