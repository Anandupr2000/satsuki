import type { Metadata } from 'next'
import { getPayloadClient } from '@/lib/payload'
import { previewEmailChangeLink } from '@/lib/rbac/staffApprovals'
import { StaffVerifyEmail } from '@/components/StaffVerifyEmail'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Confirm your new email', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams
  const payload = await getPayloadClient()
  const valid = token ? await previewEmailChangeLink(payload, token) : false
  if (!valid || !token) return (<section className="section auth-card"><h1 className="page-title">Link not valid</h1><p className="text-error">This link has expired or was already used.</p></section>)
  return (
    <section className="section auth-card">
      <h1 className="page-title">Confirm your new email</h1>
      <p>Confirming makes this address your staff sign-in and signs you out everywhere.</p>
      <StaffVerifyEmail token={token} />
    </section>
  )
}
