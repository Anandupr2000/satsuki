import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { getPayloadClient } from '@/lib/payload'
import { isAdminUser } from '@/lib/access'
import { PREVIEW_LABELS, previewEmail } from '@/lib/emailPreview'
import { withCapture } from '@/lib/obs/route'
import { captureError } from '@/lib/obs/capture'

// Admin-only. Renders an email with sample data, exactly as it would be sent. Sends nothing, stores nothing.
async function handleGET(req: Request) {
  const payload = await getPayloadClient()
  const { user } = await payload.auth({ headers: await headers() })
  if (!isAdminUser(user)) return NextResponse.json({ message: 'Not allowed.' }, { status: 403 })
  const key = new URL(req.url).searchParams.get('t')
  if (!key) return NextResponse.json({ options: Object.entries(PREVIEW_LABELS).map(([value, label]) => ({ value, label })) })
  try {
    const out = await previewEmail(payload, key)
    if (!out) return NextResponse.json({ message: 'Unknown email.' }, { status: 404 })
    return NextResponse.json(out, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    captureError({ category: 'email', severity: 'warning', module: 'email-preview', operation: String(key).slice(0, 60), error: e })
    return NextResponse.json({ message: `Render failed: ${String((e as any)?.message || e).slice(0, 300)}` }, { status: 500 })
  }
}

export const GET = withCapture('email-preview', handleGET, 'cms_admin')
