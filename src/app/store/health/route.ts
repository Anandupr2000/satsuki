import { getPayloadClient } from '@/lib/payload'
import { withCapture } from '@/lib/obs/route'
import { captureError } from '@/lib/obs/capture'

// Liveness + database check for the host's health probe (Render). Public by design, so it returns nothing but ok/not ok.
async function handleGET() {
  try {
    const payload = await getPayloadClient()
    await payload.count({ collection: 'users', overrideAccess: true })
    return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    captureError({ category: 'system', severity: 'critical', module: 'health', operation: 'database-check', error })
    return Response.json({ ok: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}

export const GET = withCapture('health', handleGET, 'system')
