import type { Metadata } from 'next'
import { getPayloadClient } from '@/lib/payload'
import { checkStaffToken } from '@/lib/rbac/staffTokens'
import { StaffAuthForm } from '@/components/StaffAuthForm'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Set up your staff account', robots: { index: false, follow: false }, referrer: 'no-referrer' }

// Private staff page. Opening it changes nothing; codes are only checked here and used up when the form is saved.
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams
  const payload = await getPayloadClient()
  const valid = token ? (await checkStaffToken(payload, 'staff_invite', token)) != null : false
  if (!valid) return (<section className="section auth-card"><h1 className="page-title">Link not valid</h1><p className="text-error">This link has expired or was already used. Ask a Super Administrator for a new one.</p></section>)
  return (
    <section className="section auth-card">
      <h1 className="page-title">Set up your staff account</h1>
      <StaffAuthForm mode="accept" token={token} />
    </section>
  )
}
