// PAY-01: one-time, idempotent import of the legacy STRIPE_* environment variables, plus safe order backfill.
// Never prints or returns secrets. Never overwrites CMS values. Used by src/scripts/import-payment-env.ts and the tests.
import type { Payload } from 'payload'
import { type Mode, sessionIdMode, stripeKeyMode } from './model'
import { createRevision, legacyStripeEnv, loadSettings, recordAudit } from './server'

const INTERNAL = { paymentsInternal: true } as any

export type ImportReport = { imported: boolean; skippedReason?: string; mode?: Mode; revisionId?: number | null; cutover?: boolean; backfilled: number; flagged: number }

export async function importLegacyStripeEnv(payload: Payload, opts: { cutover?: boolean; backfill?: boolean } = {}): Promise<ImportReport> {
  const report: ImportReport = { imported: false, backfilled: 0, flagged: 0 }
  const env = legacyStripeEnv()
  if (!env || !env.webhookSecret) return { ...report, skippedReason: 'STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET must both be set.' }
  const mode = stripeKeyMode(env.key)
  if (!mode) return { ...report, skippedReason: 'STRIPE_SECRET_KEY is not a sk_test_/sk_live_ (or rk_) key, so its mode cannot be established.' }
  report.mode = mode
  const settings = await loadSettings(payload)
  if (!settings) return { ...report, skippedReason: 'Payment settings could not be read.' }

  let revisionId = settings.creds.stripe[mode].revisionId
  if (revisionId) {
    report.skippedReason = `The ${mode} Stripe credential set is not empty; nothing was overwritten.`
  } else {
    revisionId = await createRevision(payload, undefined, { provider: 'stripe', mode, secretKey: env.key, webhookSecret: env.webhookSecret, source: 'env_import', actor: 'import-payment-env' })
    const raw: any = await (payload as any).findGlobal({ slug: 'payment-settings', depth: 0, overrideAccess: true }).catch(() => ({}))
    const stripe = raw?.stripe || {}
    await (payload as any).updateGlobal({ slug: 'payment-settings', overrideAccess: true, context: INTERNAL,
      data: { stripe: { ...stripe, mode, [mode]: { ...(stripe[mode] || {}), revisionId, secretKeySet: true, webhookSecretSet: true } } } })
    await recordAudit(payload, undefined, 'import-payment-env', `Stripe ${mode} credentials imported from environment`, 'env_imported', { mode, revisionId })
    report.imported = true
  }
  report.revisionId = revisionId

  if (opts.cutover) {
    const after = await loadSettings(payload)
    const ref = after?.creds.stripe[after.stripe.mode]
    if (after && ref?.secretSet && ref.webhookSet) {
      await (payload as any).updateGlobal({ slug: 'payment-settings', overrideAccess: true, context: INTERNAL, data: { legacyEnvCheckout: false } })
      await recordAudit(payload, undefined, 'import-payment-env', 'Cutover: new checkouts no longer use environment keys', 'cutover')
      report.cutover = true
    } else {
      report.cutover = false
      report.skippedReason = (report.skippedReason ? report.skippedReason + ' ' : '') + 'Cutover skipped: the selected Stripe mode has no complete CMS credentials.'
    }
  }

  if (opts.backfill) {
    // Only orders whose mode is provable from their own Stripe session id (cs_test_/cs_live_) and whose mode matches
    // the imported environment credentials are mapped. Anything else is flagged for review and left untouched.
    const importedRev = await (payload as any).find({ collection: 'payment-credentials', depth: 0, limit: 1, overrideAccess: true,
      where: { and: [{ provider: { equals: 'stripe' } }, { mode: { equals: mode } }, { source: { equals: 'env_import' } }] } })
    const mapTo = importedRev.docs[0]?.id as number | undefined
    for (let page = 1; page < 1000; page++) {
      const { docs, hasNextPage } = await (payload as any).find({ collection: 'orders', depth: 0, limit: 100, page, overrideAccess: true,
        where: { and: [{ paymentMethod: { equals: 'stripe' } }, { paymentRevision: { exists: false } }, { stripeSessionId: { exists: true } }] } })
      for (const o of docs) {
        const m = sessionIdMode(o.stripeSessionId)
        if (o.paymentRevision != null) continue
        if (m === mode && mapTo) {
          await (payload as any).update({ collection: 'orders', id: o.id, depth: 0, overrideAccess: true, context: { stockHandled: true },
            data: { paymentProvider: 'stripe', paymentMode: m, paymentRevision: mapTo } })
          report.backfilled++
        } else if (!/Payment account\/mode could not be established/.test(o.reviewNote || '')) {
          await (payload as any).update({ collection: 'orders', id: o.id, depth: 0, overrideAccess: true, context: { stockHandled: true },
            data: { needsReview: true, reviewNote: [o.reviewNote, 'Payment account/mode could not be established automatically. Map it by hand before resuming or reconciling.'].filter(Boolean).join(' ') } })
          report.flagged++
        }
      }
      if (!hasNextPage) break
    }
  }
  return report
}
