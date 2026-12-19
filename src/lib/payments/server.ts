// PAY-01 server-only payment layer. Never import this from client components.
// Raw credentials leave this file only as short-lived Stripe/fetch clients; they are never returned, logged or stored in orders.
import Stripe from 'stripe'
import type { Payload } from 'payload'
import { decryptSecret, encryptSecret } from '../crypto'
import { ACCOUNT_DEFAULTS, mergeDefaults } from '../accountText'
import {
  type Availability, type LegacyStripe, type Mode, type Provider, type Settings,
  computeAvailability, normalizeSettings, sessionIdMode, stripeKeyMode,
} from './model'
import { captureError } from '../obs/capture'

const READ = { readSecrets: true } as any
const MAX_WEBHOOK_CANDIDATES = 8

// ---------- settings ----------
/** Null means "could not read the settings": callers must treat checkout as unavailable (fail closed). */
export async function loadSettings(payload: Payload): Promise<Settings | null> {
  try {
    const raw = await (payload as any).findGlobal({ slug: 'payment-settings', depth: 1, overrideAccess: true })
    return normalizeSettings(raw)
  } catch (e) {
    console.error('Payment settings unreadable', e instanceof Error ? e.message : 'unknown error')
    captureError({ category: 'payment', severity: 'error', module: 'payments', operation: 'load-settings', error: e })
    return null
  }
}

/** The pre-cutover environment variables. Used for NEW checkouts only while settings.legacyEnvCheckout is true. */
export function legacyStripeEnv(): { key: string; webhookSecret: string; mode: Mode | null } | null {
  const key = process.env.STRIPE_SECRET_KEY || ''
  if (!key) return null
  return { key, webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '', mode: stripeKeyMode(key) }
}
export function legacyStatus(): LegacyStripe {
  const l = legacyStripeEnv()
  return { ok: Boolean(l && l.mode && l.webhookSecret), mode: l?.mode ?? null }
}

export async function loadState(payload: Payload): Promise<{ settings: Settings; availability: Availability } | null> {
  const settings = await loadSettings(payload)
  return settings ? { settings, availability: computeAvailability(settings, legacyStatus()) } : null
}

export async function contactFallback(payload: Payload): Promise<string> {
  try {
    const raw = await (payload as any).findGlobal({ slug: 'account-settings', depth: 0 })
    return mergeDefaults(ACCOUNT_DEFAULTS, raw).general.contactUrl
  } catch {
    return ACCOUNT_DEFAULTS.general.contactUrl
  }
}

// ---------- revisions ----------
export const keyHint = (k: string) => '…' + k.slice(-4)

export async function loadRevision(payload: Payload, id: unknown): Promise<any | null> {
  if (!Number.isInteger(id) || (id as number) < 1) return null
  try {
    return await (payload as any).findByID({ collection: 'payment-credentials', id, depth: 0, overrideAccess: true, context: READ })
  } catch {
    return null
  }
}

export type Secrets = { secretKey: string; webhookSecret: string; publicKey: string }
/** Decrypts one revision. Throws on a bad key or tampering: callers must fail closed. */
export function revisionSecrets(rev: any): Secrets {
  return {
    secretKey: rev.secretKeyEnc ? decryptSecret(rev.secretKeyEnc) : '',
    webhookSecret: rev.webhookSecretEnc ? decryptSecret(rev.webhookSecretEnc) : '',
    publicKey: rev.publicKey || '',
  }
}

export async function createRevision(payload: Payload, req: any, v: {
  provider: Provider; mode: Mode; secretKey: string; webhookSecret: string; publicKey?: string
  source?: 'cms' | 'env_import'; actor?: string; accountId?: string | null
}): Promise<number> {
  const prior = await (payload as any).find({ collection: 'payment-credentials', depth: 0, limit: 50, overrideAccess: true, req,
    where: { and: [{ provider: { equals: v.provider } }, { mode: { equals: v.mode } }, { status: { equals: 'current' } }] } })
  const rev = await (payload as any).create({
    collection: 'payment-credentials', overrideAccess: true, depth: 0, req,
    data: {
      provider: v.provider, mode: v.mode, status: 'current', source: v.source ?? 'cms',
      publicKey: v.publicKey || undefined,
      secretKeyEnc: encryptSecret(v.secretKey), // encrypted exactly once, here
      webhookSecretEnc: v.webhookSecret ? encryptSecret(v.webhookSecret) : undefined,
      keyHint: keyHint(v.secretKey), accountId: v.accountId || undefined, createdByEmail: v.actor,
    },
  })
  const now = new Date().toISOString()
  for (const old of prior.docs) {
    await (payload as any).update({ collection: 'payment-credentials', id: old.id, overrideAccess: true, depth: 0, req,
      data: { status: 'superseded', supersededAt: now } })
  }
  return rev.id
}

export async function recordAudit(payload: Payload, req: any, actor: string | undefined, summary: string, action: string, details?: Record<string, unknown>) {
  try {
    await (payload as any).create({ collection: 'payment-audit', overrideAccess: true, depth: 0, req, data: { action, actor: actor || 'system', summary, details: details || {} } })
  } catch (e) {
    console.error('Payment audit write failed', e instanceof Error ? e.message : 'unknown error')
    captureError({ category: 'payment', severity: 'error', module: 'payments', operation: 'audit-write', error: e })
  }
}

// ---------- Stripe clients ----------
// A fresh client per use: no module-level singleton, so a saved change takes effect immediately in every process.
const stripeClient = (secretKey: string) => new Stripe(secretKey)

export type NewCheckoutStripe = { stripe: Stripe; mode: Mode; revisionId: number | null }

/** Credentials for a NEW checkout. CMS only, except the explicit pre-cutover legacy switch. Null = not usable. */
export async function stripeForNewCheckout(payload: Payload, s: Settings): Promise<NewCheckoutStripe | null> {
  try {
    if (s.legacyEnvCheckout) {
      const l = legacyStripeEnv()
      return l && l.mode && l.webhookSecret ? { stripe: stripeClient(l.key), mode: l.mode, revisionId: null } : null
    }
    const mode = s.stripe.mode
    const rev = await loadRevision(payload, s.creds.stripe[mode].revisionId)
    if (!rev || rev.provider !== 'stripe' || rev.mode !== mode || rev.status !== 'current') return null
    const secrets = revisionSecrets(rev)
    if (!secrets.secretKey || !secrets.webhookSecret || stripeKeyMode(secrets.secretKey) !== mode) return null
    return { stripe: stripeClient(secrets.secretKey), mode, revisionId: rev.id }
  } catch (e) {
    console.error('Stripe credentials unusable', e instanceof Error ? e.message : 'unknown error')
    captureError({ category: 'payment', severity: 'error', module: 'payments', operation: 'stripe-credentials', error: e })
    return null
  }
}

/**
 * Credentials for an EXISTING order, always from the order's own provider/mode/account, never from the current selection.
 * Key rotation inside one Stripe account: the newest non-retired revision of the SAME account is preferred,
 * because the old key may have been revoked. A different account is never used.
 */
export async function resolveOrderCredentials(payload: Payload, order: any): Promise<{ secretKey: string; revisionId: number | null; mode: Mode | null } | null> {
  try {
    if (order?.paymentMethod && order.paymentMethod !== 'stripe') return null
    if (order?.paymentRevision == null) {
      // Legacy order from before PAY-01: only the original environment key may serve it, and never across test/live.
      const l = legacyStripeEnv()
      if (!l || !l.mode) return null
      const sessionMode = order?.paymentMode || sessionIdMode(order?.stripeSessionId)
      if (sessionMode && sessionMode !== l.mode) return null
      return { secretKey: l.key, revisionId: null, mode: l.mode }
    }
    let rev = await loadRevision(payload, order.paymentRevision)
    if (!rev || rev.provider !== 'stripe') return null
    if (rev.accountId) {
      const { docs } = await (payload as any).find({ collection: 'payment-credentials', depth: 0, limit: 1, sort: '-id', overrideAccess: true, context: READ,
        where: { and: [{ provider: { equals: 'stripe' } }, { mode: { equals: rev.mode } }, { accountId: { equals: rev.accountId } }, { status: { not_equals: 'retired' } }] } })
      if (docs[0]) rev = docs[0]
    }
    if (rev.status === 'retired') return null
    const { secretKey } = revisionSecrets(rev)
    return secretKey ? { secretKey, revisionId: rev.id, mode: rev.mode } : null
  } catch (e) {
    console.error('Order credentials unusable', e instanceof Error ? e.message : 'unknown error')
    captureError({ category: 'payment', severity: 'error', module: 'payments', operation: 'order-credentials', error: e })
    return null
  }
}

export async function stripeForOrder(payload: Payload, order: any): Promise<Stripe | null> {
  const c = await resolveOrderCredentials(payload, order)
  return c ? stripeClient(c.secretKey) : null
}

// ---------- webhooks ----------
export type WebhookCandidate = { revisionId: number | null; legacyEnv: boolean; mode: Mode; accountId: string | null; source: string; secret: string }

async function webhookCandidates(payload: Payload): Promise<WebhookCandidate[]> {
  const out: WebhookCandidate[] = []
  try {
    const { docs } = await (payload as any).find({ collection: 'payment-credentials', depth: 0, limit: MAX_WEBHOOK_CANDIDATES, sort: '-id', overrideAccess: true, context: READ,
      where: { and: [{ provider: { equals: 'stripe' } }, { status: { not_equals: 'retired' } }] } })
    for (const rev of docs) {
      try {
        const { webhookSecret } = revisionSecrets(rev)
        if (webhookSecret) out.push({ revisionId: rev.id, legacyEnv: false, mode: rev.mode, accountId: rev.accountId || null, source: rev.source || 'cms', secret: webhookSecret })
      } catch { /* an undecryptable revision can never verify anything */ }
    }
  } catch (e) {
    console.error('Webhook credentials unreadable', e instanceof Error ? e.message : 'unknown error')
    captureError({ category: 'payment', severity: 'error', module: 'payments', operation: 'webhook-credentials', error: e })
  }
  const l = legacyStripeEnv()
  if (l && l.mode && l.webhookSecret) out.push({ revisionId: null, legacyEnv: true, mode: l.mode, accountId: null, source: 'env', secret: l.webhookSecret })
  return out
}

/** Verifies the signature of the RAW body against each non-retired signing secret. The matching secret decides the mode/account. */
export async function verifyStripeWebhook(payload: Payload, raw: string, signature: string | null): Promise<{ event: Stripe.Event; candidate: WebhookCandidate } | null> {
  if (!signature) return null
  const verifier = new Stripe('sk_test_signature_check_only') // never makes a request
  for (const candidate of await webhookCandidates(payload)) {
    try {
      const event = verifier.webhooks.constructEvent(raw, signature, candidate.secret)
      // Wrong mode is rejected: a live event can never be accepted by a test secret, or the reverse.
      if (candidate.mode === 'live' ? event.livemode !== true : event.livemode === true) return null
      return { event, candidate }
    } catch { /* try the next signing secret */ }
  }
  return null
}

/** Is this verified event allowed to touch this order? Same provider, same mode, same account (or the very same revision). */
export async function orderScopeAllows(payload: Payload, order: any, c: WebhookCandidate): Promise<boolean> {
  if (order.paymentRevision != null) {
    if (c.revisionId === order.paymentRevision) return true
    const orderRev = await loadRevision(payload, order.paymentRevision)
    return Boolean(orderRev && c.accountId && orderRev.accountId === c.accountId && orderRev.mode === c.mode && orderRev.provider === 'stripe')
  }
  if (order.paymentMode && order.paymentMode !== c.mode) return false
  const sm = sessionIdMode(order.stripeSessionId)
  if (sm && sm !== c.mode) return false
  return c.legacyEnv || c.source === 'env_import'
}

// ---------- connection tests (read-only, sanitised) ----------
export type TestResult = { ok: boolean; message: string; accountId?: string | null }

export async function testStripeConnection(secretKey: string, mode: Mode): Promise<TestResult> {
  try {
    const stripe = stripeClient(secretKey)
    const balance = await stripe.balance.retrieve() // read-only; never creates a charge or payment
    if (balance.livemode !== (mode === 'live')) return { ok: false, message: `The key works but belongs to ${balance.livemode ? 'live' : 'test'} mode, not ${mode} mode.` }
    let accountId: string | null = null
    try { accountId = (await stripe.accounts.retrieve()).id } catch { /* restricted keys may not read the account */ }
    return { ok: true, message: 'Connected to Stripe. This does not prove webhook delivery: send a test event from the Stripe dashboard.', accountId }
  } catch (e: any) {
    const t = e?.type as string | undefined
    return { ok: false, message: t === 'StripeAuthenticationError' ? 'Stripe rejected this key.' : t === 'StripePermissionError' ? 'This key lacks permission to read the balance.'
      : t === 'StripeRateLimitError' ? 'Stripe is rate limiting requests. Try again shortly.' : t === 'StripeConnectionError' ? 'Could not reach Stripe.' : 'The Stripe check failed.' }
  }
}

export async function testRazorpayConnection(keyId: string, keySecret: string): Promise<TestResult> {
  try {
    const res = await fetch('https://api.razorpay.com/v1/payments?count=1', {
      headers: { Authorization: 'Basic ' + Buffer.from(`${keyId}:${keySecret}`).toString('base64') },
      signal: AbortSignal.timeout(10_000),
    })
    if (res.ok) return { ok: true, message: 'Razorpay accepted these credentials. Razorpay payments are not available to shoppers yet.' }
    return { ok: false, message: res.status === 401 ? 'Razorpay rejected these credentials.' : 'The Razorpay check failed.' }
  } catch {
    return { ok: false, message: 'Could not reach Razorpay.' }
  }
}