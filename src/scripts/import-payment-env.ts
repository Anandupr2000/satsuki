import { getPayload } from 'payload'
import config from '../payload.config'
import { importLegacyStripeEnv } from '../lib/payments/migrate'

// One-time, idempotent. Usage:  npm run payments:import-env -- [--backfill] [--cutover]
//   (no flags)  import STRIPE_SECRET_KEY/STRIPE_WEBHOOK_SECRET into the CMS if that mode's credential set is empty
//   --backfill  map older Stripe orders to the imported credentials where test/live is provable from the session id
//   --cutover   stop using the environment keys for NEW checkouts (only if complete CMS credentials exist)
// Secrets are never printed.
const args = process.argv.slice(2)
const payload = await getPayload({ config })
try {
  const report = await importLegacyStripeEnv(payload, { backfill: args.includes('--backfill'), cutover: args.includes('--cutover') })
  console.log(report)
  if (report.skippedReason && !report.imported && !report.revisionId) process.exitCode = 1
} finally {
  await payload.destroy()
}
