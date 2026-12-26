import Link from 'next/link'
import type { Metadata } from 'next'
import { getAccountSettings } from '@/lib/accountText'
import { getPayloadClient } from '@/lib/payload'
import { checkSetupToken, loadSetupSubject } from '@/lib/setupTokens'
import { SetupForm } from '@/components/AccountForms'

// A link in an email may be opened by a mail scanner, so this page only LOOKS: it never uses the code up and never
// changes anything. The code is used when the shopper submits the form (setupPasswordAction), which checks it all again.
export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Choose your password', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default async function SetupPage({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token: raw } = await searchParams
  const token = typeof raw === 'string' ? raw : ''
  const s = await getAccountSettings()
  let valid = false
  if (token) {
    try {
      const payload = await getPayloadClient()
      const grant = await checkSetupToken(payload, 'email_setup', token)
      valid = Boolean(grant && (await loadSetupSubject(payload, undefined, grant)))
    } catch {
      valid = false
    }
  }
  return (
    <section className="section auth-card">
      <h1 className="page-title">{s.setup.title}</h1>
      {valid ? (
        <SetupForm t={s.setup} token={token} />
      ) : (
        <>
          <p className="text-error">{s.setup.invalidLink}</p>
          <Link prefetch={false} href="/account/login" className="btn">{s.setup.loginLink}</Link>
        </>
      )}
    </section>
  )
}
