import { redirect } from 'next/navigation'
import type { Metadata } from 'next'
import { getAccountSettings } from '@/lib/accountText'
import { getCustomer, safeNext } from '@/lib/customer'
import { LoginForm } from '@/components/AccountForms'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Log in', robots: { index: false, follow: false } }

type Props = { searchParams: Promise<{ next?: string; order?: string; t?: string }> }

export default async function LoginPage({ searchParams }: Props) {
  const q = await searchParams
  if (await getCustomer()) redirect(safeNext(q.next) || '/account')
  const s = await getAccountSettings()
  return (
    <section className="section auth-card">
      <h1 className="page-title">{s.login.title}</h1>
      <LoginForm t={s.login} next={safeNext(q.next)} order={q.order} token={q.t} />
    </section>
  )
}