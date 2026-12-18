import { getPayloadClient } from '@/lib/payload'

// Liveness + database check for the host's health probe (Render). Public by design, so it returns nothing but ok/not ok.
export async function GET() {
  try {
    const payload = await getPayloadClient()
    await payload.count({ collection: 'users', overrideAccess: true })
    return Response.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
