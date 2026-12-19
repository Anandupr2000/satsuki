import { NextResponse } from 'next/server'
import { getPayloadClient } from '@/lib/payload'
import { requireAdmin } from '@/lib/payments/adminGuard'
import { computeAvailability, MODES, type Mode, type Provider } from '@/lib/payments/model'
import { legacyStatus, loadRevision, loadSettings, recordAudit, revisionSecrets, testRazorpayConnection, testStripeConnection } from '@/lib/payments/server'
import { siteUrl } from '@/lib/orderLinks'
import { withCapture } from '@/lib/obs/route'
import { captureError } from '@/lib/obs/capture'

export const dynamic = 'force-dynamic'
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

async function outstanding(payload: any, revisionId: number) {
  // Unresolved payment needs: unpaid holds, or paid/any orders flagged for review.
  const waiting = await payload.count({ collection: 'orders', overrideAccess: true, where: { and: [{ paymentRevision: { equals: revisionId } }, { status: { equals: 'awaiting_payment' } }] } })
  const review = await payload.count({ collection: 'orders', overrideAccess: true, where: { and: [{ paymentRevision: { equals: revisionId } }, { needsReview: { equals: true } }] } })
  return (waiting.totalDocs || 0) + (review.totalDocs || 0)
}

// Safe status for the admin panel: no secrets, no ciphertext.
async function handleGET(req: Request) {
  const payload = await getPayloadClient()
  const auth = await requireAdmin(payload, req, { mutating: false })
  if (!auth.ok) return json({ message: auth.message }, auth.status)
  const settings = await loadSettings(payload)
  if (!settings) { captureError({ category: 'payment', severity: 'error', module: 'admin-payments', operation: 'load-settings', message: 'Payment settings could not be read' }); return json({ message: 'Payment settings could not be read.' }, 500) }
  const availability = computeAvailability(settings, legacyStatus())
  const { docs } = await (payload as any).find({ collection: 'payment-credentials', depth: 0, limit: 100, sort: '-createdAt', overrideAccess: true })
  const revisions = []
  for (const r of docs) {
    const open = await outstanding(payload, r.id)
    const isCurrent = (['stripe', 'razorpay'] as Provider[]).some((p) => MODES.some((m) => settings.creds[p][m].revisionId === r.id))
    revisions.push({ id: r.id, provider: r.provider, mode: r.mode, status: r.status, source: r.source, keyHint: r.keyHint, accountId: r.accountId || null, createdAt: r.createdAt,
      verifiedAt: r.verifiedAt || null, lastTestOk: r.lastTestOk ?? null, lastTestMessage: r.lastTestMessage || null, outstandingOrders: open, canRetire: r.status !== 'retired' && !isCurrent && open === 0 })
  }
  return json({
    master: settings.paymentsEnabled, active: settings.activeOnlineProvider, legacyEnvCheckout: settings.legacyEnvCheckout,
    webhookUrl: `${siteUrl()}/store/webhook`, checkoutAvailable: availability.checkoutAvailable,
    methods: Object.values(availability.methods), stripeMode: settings.stripe.mode, razorpayMode: settings.razorpay.mode,
    credentialSets: (['stripe', 'razorpay'] as Provider[]).flatMap((p) => MODES.map((m) => ({ provider: p, mode: m, revisionId: settings.creds[p][m].revisionId }))),
    revisions,
  })
}

async function handlePOST(req: Request) {
  const payload = await getPayloadClient()
  const auth = await requireAdmin(payload, req, { mutating: true })
  if (!auth.ok) return json({ message: auth.message }, auth.status)
  const body = (await req.json().catch(() => ({}))) as { action?: string; provider?: string; mode?: string; revisionId?: number; confirm?: string }
  const actor = auth.user.email as string

  if (body.action === 'test') {
    if ((body.provider !== 'stripe' && body.provider !== 'razorpay') || !MODES.includes(body.mode as Mode)) return json({ message: 'Unknown credential set.' }, 400)
    const provider = body.provider as Provider, mode = body.mode as Mode
    const settings = await loadSettings(payload)
    const rev = settings ? await loadRevision(payload, settings.creds[provider][mode].revisionId) : null
    if (!rev) return json({ ok: false, message: `No ${mode} credentials are saved. Save them first, then test.` }, 400)
    let secrets
    try { secrets = revisionSecrets(rev) } catch (error) { captureError({ category: 'payment', severity: 'error', module: 'admin-payments', operation: 'decrypt-credentials', error }); return json({ ok: false, message: 'The saved credentials could not be decrypted. Check ENCRYPTION_KEY or enter them again.' }, 500) }
    const result = provider === 'stripe' ? await testStripeConnection(secrets.secretKey, mode) : await testRazorpayConnection(secrets.publicKey, secrets.secretKey)
    const now = new Date().toISOString()
    await (payload as any).update({ collection: 'payment-credentials', id: rev.id, overrideAccess: true, depth: 0,
      data: { lastTestAt: now, lastTestOk: result.ok, lastTestMessage: result.message, ...(result.ok ? { verifiedAt: now } : {}), ...(result.ok && result.accountId ? { accountId: result.accountId } : {}) } })
    await recordAudit(payload, undefined, actor, `${provider} ${mode} connection test ${result.ok ? 'passed' : 'failed'}`, 'connection_test', { provider, mode, ok: result.ok })
    return json({ ok: result.ok, message: result.message, testedAt: now, mode, provider })
  }

  if (body.action === 'retire') {
    if (body.confirm !== 'RETIRE') return json({ message: 'Type RETIRE to confirm.' }, 400)
    const rev = await loadRevision(payload, body.revisionId)
    const settings = await loadSettings(payload)
    if (!rev || !settings) return json({ message: 'Revision not found.' }, 404)
    const inUse = (['stripe', 'razorpay'] as Provider[]).some((p) => MODES.some((m) => settings.creds[p][m].revisionId === rev.id))
    if (inUse) return json({ message: 'This revision is in use for new checkouts. Replace or clear it first.' }, 409)
    const open = await outstanding(payload, rev.id)
    if (open > 0) return json({ message: `${open} unresolved order(s) still depend on this revision.` }, 409)
    if (rev.status === 'retired') return json({ message: 'Already retired.' }, 409)
    await (payload as any).update({ collection: 'payment-credentials', id: rev.id, overrideAccess: true, depth: 0, data: { status: 'retired', retiredAt: new Date().toISOString(), retiredByEmail: actor } })
    await recordAudit(payload, undefined, actor, `${rev.provider} ${rev.mode} credential revision ${rev.id} retired`, 'revision_retired', { revisionId: rev.id })
    return json({ ok: true, message: 'Revision retired.' })
  }
  return json({ message: 'Unknown action.' }, 400)
}

export const GET = withCapture('admin-payments', handleGET, 'payment')
export const POST = withCapture('admin-payments', handlePOST, 'payment')
