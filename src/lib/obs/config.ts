import type { Payload } from 'payload'
import { captureError, type ErrorCategory, type Severity } from './capture'
import { currentStorage } from '../storageSettings'
import { loadState } from '../payments/server'

/**
 * OBS-01: configuration that is missing or wrong is an error too, not only a failure at run time. Each finding is recorded
 * through the normal capture path (so it shows in Errors and the sheet), under module `config`, one row per problem.
 * Run once at start-up and then at most once an hour from the scheduler: an unchanged problem only counts up, and the
 * hourly gap keeps the sheet from being rewritten every minute.
 */
export type ConfigFinding = { category: ErrorCategory; severity: Severity; operation: string; message: string }
export const CONFIG_CHECK_GAP_MS = 60 * 60_000
const g = globalThis as typeof globalThis & { __obsConfigAt?: number }

const settled = async <T>(fn: () => Promise<T>): Promise<T | undefined> => { try { return await fn() } catch { return undefined } }

/** Pure environment checks (no database), so they can be tested with a fake environment. */
export function checkEnvironment(env: NodeJS.ProcessEnv = process.env): ConfigFinding[] {
  const out: ConfigFinding[] = []
  const add = (category: ErrorCategory, severity: Severity, operation: string, message: string) => out.push({ category, severity, operation, message })
  const prod = env.NODE_ENV === 'production'
  if (!env.ENCRYPTION_KEY) add('system', 'error', 'ENCRYPTION_KEY', 'ENCRYPTION_KEY is not set: saved email, storage and payment secrets cannot be read or written')
  else if (!/^[0-9a-fA-F]{64}$/.test(env.ENCRYPTION_KEY)) add('system', 'error', 'ENCRYPTION_KEY', 'ENCRYPTION_KEY is not 64 hex characters')
  if (!env.CRON_SECRET) add('system', 'error', 'CRON_SECRET', 'CRON_SECRET is not set: the scheduler is disabled, so emails are not retried and errors are not sent to the sheet')
  if (!env.ORDER_LINK_SECRET) add('system', 'warning', 'ORDER_LINK_SECRET', 'ORDER_LINK_SECRET is not set: order links are signed with PAYLOAD_SECRET instead')
  if (prod) {
    const site = env.NEXT_PUBLIC_SITE_URL || ''
    if (!site) add('system', 'error', 'NEXT_PUBLIC_SITE_URL', 'NEXT_PUBLIC_SITE_URL is not set: links in emails and same-origin checks will point at localhost')
    else if (!/^https:\/\//.test(site) || /localhost|127\.0\.0\.1/.test(site)) add('system', 'error', 'NEXT_PUBLIC_SITE_URL', 'NEXT_PUBLIC_SITE_URL is not a public https address')
    if (!/^postgres(ql)?:\/\//.test(env.DATABASE_URI || '')) add('system', 'error', 'DATABASE_URI', 'DATABASE_URI is not a PostgreSQL address in production')
    if (env.TRUST_PROXY !== 'true') add('system', 'warning', 'TRUST_PROXY', 'TRUST_PROXY is not true behind the host proxy: every visitor looks like one IP to the rate limits')
  }
  return out
}

/** Settings stored in the database (email, storage, payments, observability). */
export async function checkSettings(payload: Payload, env: NodeJS.ProcessEnv = process.env): Promise<ConfigFinding[]> {
  const out: ConfigFinding[] = []
  const add = (category: ErrorCategory, severity: Severity, operation: string, message: string) => out.push({ category, severity, operation, message })
  const email: any = await settled(() => payload.findGlobal({ slug: 'email-settings', depth: 0, overrideAccess: true }))
  if (email && (!email.provider || email.provider === 'none')) add('email', 'error', 'provider', 'Email is not set up (Email settings → Provider): no customer or staff email can be sent')
  if (env.NODE_ENV === 'production') {
    const storage = await settled(() => currentStorage(payload))
    if (storage && storage.provider === 'local') add('system', 'warning', 'storage', 'File storage is the server disk in production: uploads are lost on every deploy (set the R2 variables or File storage settings)')
  }
  const pay: any = await settled(() => loadState(payload as any))
  if (pay === null) add('payment', 'error', 'settings', 'Payment settings could not be read')
  else if (pay && pay.availability && !pay.availability.checkoutAvailable) add('payment', 'warning', 'checkout', 'Checkout is unavailable to shoppers: the master switch is off or no payment method is ready')
  const obs: any = await settled(() => payload.findGlobal({ slug: 'observability-settings' as any, depth: 0, overrideAccess: true }))
  if (obs?.enabled && !(obs.spreadsheetId && obs.serviceAccountKey)) add('system', 'warning', 'observability', 'Sending errors to the Google Sheet is switched on but the sheet link or service-account key is missing')
  return out
}

/** Records every finding. `force` skips the hourly gap (start-up, the Errors page, tests). Never throws. */
export async function runConfigCheck(payload: Payload, opts: { force?: boolean; env?: NodeJS.ProcessEnv; now?: number } = {}): Promise<ConfigFinding[]> {
  const now = opts.now ?? Date.now()
  if (!opts.force && g.__obsConfigAt && now - g.__obsConfigAt < CONFIG_CHECK_GAP_MS) return []
  g.__obsConfigAt = now
  try {
    const found = [...checkEnvironment(opts.env), ...(await checkSettings(payload, opts.env))]
    for (const f of found) captureError({ category: f.category, severity: f.severity, module: 'config', operation: f.operation, message: f.message })
    return found
  } catch (error) {
    captureError({ category: 'system', severity: 'warning', module: 'config', operation: 'check', error })
    return []
  }
}
export const resetConfigCheckGap = () => { g.__obsConfigAt = undefined }
