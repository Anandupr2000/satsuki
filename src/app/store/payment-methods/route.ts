import { NextResponse } from 'next/server'
import { headers } from 'next/headers'
import { getPayloadClient } from '@/lib/payload'
import { isAdminUser } from '@/lib/access'
import { buildPublicView, normalizeSettings, computeAvailability, unavailableContent } from '@/lib/payments/model'
import { contactFallback, legacyStatus, loadSettings } from '@/lib/payments/server'
import { withCapture } from '@/lib/obs/route'

export const dynamic = 'force-dynamic'
const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' }

// Safe, shopper-facing payment options. Read-only: it creates no order, no hold and no payment session.
// "preview" (admin session, or a development server) only lets the page SHOW every configured method; the
// checkout route never honours it, so a preview can never start a payment.
async function handleGET() {
  const payload = await getPayloadClient()
  let preview = process.env.NODE_ENV === 'development'
  if (!preview) {
    const { user } = await payload.auth({ headers: await headers() }).catch(() => ({ user: null }))
    preview = isAdminUser(user)
  }
  const settings = await loadSettings(payload)
  const fallback = await contactFallback(payload)
  if (!settings) {
    // Unreadable settings: show the unavailable message, nothing else (fail closed).
    const blank = normalizeSettings({})
    return NextResponse.json({ checkoutAvailable: false, preview: false, text: blank.checkoutText, unavailable: unavailableContent(blank, fallback), methods: [], defaultMethod: null }, { headers: NO_STORE })
  }
  return NextResponse.json(buildPublicView(settings, computeAvailability(settings, legacyStatus()), preview, fallback), { headers: NO_STORE })
}

export const GET = withCapture('payment-methods', handleGET, 'payment')
