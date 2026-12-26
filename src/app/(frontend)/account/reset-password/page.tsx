import Link from 'next/link'
import type { Metadata } from 'next'
import { getAccountSettings } from '@/lib/accountText'
import { ResetForm } from '@/components/AccountForms'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Choose a new password', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams
  const s = await getAccountSettings()
  return (
    <section className="section auth-card">
      <h1 className="page-title">{s.reset.title}</h1>
      {token ? (
        <ResetForm t={s.reset} token={token} />
      ) : (
        <>
          <p className="text-error">{s.reset.invalidLink}</p>
          <Link prefetch={false} href="/account/forgot-password" className="btn">{s.reset.requestNew}</Link>
        </>
      )}
    </section>
  )
}