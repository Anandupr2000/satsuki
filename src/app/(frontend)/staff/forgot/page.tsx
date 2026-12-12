import type { Metadata } from 'next'

import { StaffAuthForm } from '@/components/StaffAuthForm'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Forgot your staff password', robots: { index: false, follow: false }, referrer: 'no-referrer' }

// Private staff page. Opening it changes nothing; codes are only checked here and used up when the form is saved.
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams

  return (
    <section className="section auth-card">
      <h1 className="page-title">Forgot your staff password</h1>
      <StaffAuthForm mode="forgot" token={token} />
    </section>
  )
}
