import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { getPayloadClient } from '@/lib/payload'
import { isAdminUser } from '@/lib/access'
import { sendEmail } from '@/lib/email'
import { renderEmailCard } from '@/lib/emailLayout'
import { getSite } from '@/lib/site'
import { withCapture } from '@/lib/obs/route'

async function handlePOST(req: Request) {
  const payload = await getPayloadClient()
  const { user } = await payload.auth({ headers: await headers() })
  if (!isAdminUser(user)) return NextResponse.json({ message: 'Not allowed.' }, { status: 403 })

  const { to } = (await req.json().catch(() => ({}))) as { to?: string }
  if (!to || !/^\S+@\S+\.\S+$/.test(to)) return NextResponse.json({ message: 'Enter a valid email address.' }, { status: 400 })

  const site: any = await getSite()
  const res = await sendEmail(payload, {
    to,
    kind: 'test',
    subject: 'Test email from your store',
    text: 'This is a test email. If you can read it, your email settings work.',
    html: renderEmailCard({ brand: site.brandName, colour: site.theme?.brand, badge: 'Test Email', title: 'Your email settings work', paragraphs: ['This is a test email. If you can read it, your email settings work.'], icons: ['✉', '↗', '✔'] }),
  })
  return NextResponse.json({ message: res.ok ? `Test email sent to ${to}.` : `Could not send: ${res.error}` }, { status: res.ok ? 200 : 502 })
}

export const POST = withCapture('test-email', handlePOST, 'email')
