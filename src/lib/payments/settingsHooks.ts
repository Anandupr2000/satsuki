// PAY-01: server-side rules for saving the Payment settings global. Everything here runs on the server for every
// write path (admin screen, REST, local API), so the admin UI is never the only guard.
import { APIError } from 'payload'
import {
  type CredRef, type Mode, type Provider, type Settings,
  isAllowedQrMime, isValidUpiId, normalizeOrder, normalizeSettings, safeUrl, validateCredentialFormat,
} from './model'
import { createRevision, loadRevision, recordAudit, revisionSecrets } from './server'

const SETS: [Provider, Mode][] = [['stripe', 'test'], ['stripe', 'live'], ['razorpay', 'test'], ['razorpay', 'live']]
const fail = (message: string): never => { throw new APIError(message, 400, undefined, true) }
const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)
const trimmed = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const mergeRaw = (a: any, b: any): any => {
  if (!isObj(a) || !isObj(b)) return b === undefined ? a : b
  const out: any = { ...a }
  for (const k of Object.keys(b)) out[k] = mergeRaw(a[k], b[k])
  return out
}
const liveEffective = (s: Settings) => s.paymentsEnabled && s.stripe.enabled && !s.legacyEnvCheckout && s.stripe.mode === 'live'
const onOff = (v: boolean) => (v ? 'ON' : 'OFF')

export async function paymentSettingsBeforeChange({ data, req, originalDoc }: any) {
  if ((req.context as any)?.paymentsInternal === true) return data // trusted server code only (import script); not reachable from REST
  const payload = req.payload as any
  const prevRaw = originalDoc && Object.keys(originalDoc).length ? originalDoc : await payload.findGlobal({ slug: 'payment-settings', depth: 0, overrideAccess: true, req }).catch(() => ({}))
  const prev = normalizeSettings(prevRaw)
  // Work on the COMPLETE document (saved values + what was sent), so a partial update can never blank saved settings.
  const input = data ?? {}
  const { id: _i, createdAt: _c, updatedAt: _u, globalType: _g, ...saved } = prevRaw || {}
  data = mergeRaw(saved, input)
  const actor: string | undefined = req.user?.email
  const audit: { action: string; summary: string; details?: Record<string, unknown> }[] = []
  const refs: Record<Provider, Record<Mode, CredRef>> = { stripe: { test: { ...prev.creds.stripe.test }, live: { ...prev.creds.stripe.live } }, razorpay: { test: { ...prev.creds.razorpay.test }, live: { ...prev.creds.razorpay.live } } }

  // ---- display order: every method exactly once (drag-and-drop list) ----
  if (Array.isArray(input.methodOrder)) {
    const ids = input.methodOrder.map((r: any) => r?.method)
    if (new Set(ids).size !== ids.length || ids.some((i: unknown) => !['upi_qr', 'stripe', 'razorpay'].includes(i as string)))
      fail('Each payment method can appear only once in the order list.')
    data.methodOrder = normalizeOrder(ids).map((method) => ({ method }))
  }

  // ---- credentials: encrypt once, new revision on change, explicit confirmed clear, blank keeps ----
  for (const [provider, mode] of SETS) {
    const inc = (input?.[provider]?.[mode] ?? {}) as Record<string, any>
    const prevRef = refs[provider][mode]
    const secretIn = trimmed(inc.secretKey), webIn = trimmed(inc.webhookSecret)
    const pubIn = provider === 'razorpay' && typeof inc.publicKey === 'string' ? inc.publicKey.trim() : undefined
    const label = `${provider === 'stripe' ? 'Stripe' : 'Razorpay'} ${mode}`
    let ref = prevRef
    let clearedPublic = false

    if (inc.clear === true) {
      if (inc.clearConfirm !== 'CLEAR') fail(`To remove the ${label} credentials, type CLEAR in the confirmation box.`)
      ref = { revisionId: null, secretSet: false, webhookSet: false, publicSet: false }
      clearedPublic = true
      audit.push({ action: 'credentials_cleared', summary: `${label} credentials removed from use (history kept)`, details: { provider, mode } })
    } else {
      const prevRev = prevRef.revisionId ? await loadRevision(payload, prevRef.revisionId) : null
      let prevSecrets: ReturnType<typeof revisionSecrets> | null = null
      if (prevRev) { try { prevSecrets = revisionSecrets(prevRev) } catch { prevSecrets = null } }
      const publicChanged = pubIn !== undefined && pubIn !== (prevSecrets?.publicKey ?? '') && pubIn !== ''
      if (secretIn || webIn || publicChanged) {
        const bad = validateCredentialFormat(provider, mode, { secretKey: secretIn || undefined, webhookSecret: webIn || undefined, publicKey: pubIn || undefined })
        if (bad) fail(bad)
        if (prevRef.revisionId && !prevSecrets && (!secretIn || !webIn)) fail(`The saved ${label} credentials could not be read. Enter both the secret and the webhook secret again.`)
        const secretKey = secretIn || prevSecrets?.secretKey || ''
        const webhookSecret = webIn || prevSecrets?.webhookSecret || ''
        const publicKey = provider === 'razorpay' ? (pubIn || prevSecrets?.publicKey || '') : ''
        if (!secretKey) fail(`Enter the ${label} secret key.`)
        if (provider === 'razorpay' && !publicKey) fail('Enter the Razorpay Key ID.')
        if (publicChanged && !secretIn) fail('A new Razorpay Key ID needs its matching Key secret.')
        const id = await createRevision(payload, req, { provider, mode, secretKey, webhookSecret, publicKey, actor })
        const rotation = Boolean(prevRef.revisionId)
        ref = { revisionId: id, secretSet: true, webhookSet: Boolean(webhookSecret), publicSet: provider === 'razorpay' ? Boolean(publicKey) : false }
        audit.push({ action: rotation ? 'credentials_rotated' : 'credentials_saved', summary: `${label} credentials ${rotation ? 'replaced (new revision; older revision kept)' : 'saved'}`, details: { provider, mode, revisionId: id } })
      }
    }
    refs[provider][mode] = ref
    // The server owns these fields; whatever the browser sent for them is overwritten. Secret inputs are emptied so nothing is stored.
    data[provider] = { ...(data[provider] || {}), [mode]: { ...inc, secretKey: '', webhookSecret: '', clear: false, clearConfirm: '', revisionId: ref.revisionId,
      secretKeySet: ref.secretSet, webhookSecretSet: ref.webhookSet, publicKeySet: ref.publicSet, ...(clearedPublic ? { publicKey: '' } : {}) } }
  }

  // ---- final state ----
  const merged = mergeRaw(prevRaw, data)
  const final = normalizeSettings(merged)
  final.creds = refs

  if (final.paymentsEnabled && final.activeOnlineProvider === 'razorpay')
    fail('Razorpay payments are not available yet, so it cannot be the active online gateway while payments are on. Keep Stripe active.')
  const sc = final.creds.stripe[final.stripe.mode]
  if (final.stripe.enabled && !final.legacyEnvCheckout && !(sc.secretSet && sc.webhookSet))
    fail(`Stripe is enabled but the ${final.stripe.mode} secret key and webhook signing secret are not both saved.`)
  const rc = final.creds.razorpay[final.razorpay.mode]
  if (final.razorpay.enabled && !(rc.publicSet && rc.secretSet && rc.webhookSet)) fail('Razorpay is enabled but its Key ID, Key secret and webhook secret are not all saved.')

  const url = trimmed(merged?.contactButtonUrl)
  if (url && !safeUrl(url)) fail('The contact button link must be a path on this site (starting with /) or an https:// address.')

  const upi = final.upi
  if (upi.upiId && !isValidUpiId(upi.upiId)) fail('The UPI ID is not in a valid format (for example name@bank).')
  if (upi.enabled && (!upi.payeeName || !isValidUpiId(upi.upiId))) fail('Direct UPI QR needs a payee name and a valid UPI ID before it can be enabled.')
  const q = merged?.upi?.qrImage
  const qid = isObj(q) ? q.id : q
  if (qid) {
    const media = await payload.findByID({ collection: 'media', id: qid, depth: 0, overrideAccess: true, req }).catch(() => null)
    if (!media || !isAllowedQrMime(media.mimeType)) fail('The QR image must be a PNG, JPEG or WebP file.')
  }

  // Going live is deliberate: explicit confirmation, and the live credentials must have passed a connection test.
  if (liveEffective(final) && !liveEffective(prev)) {
    if (trimmed(input?.stripe?.liveConfirm) !== 'GO LIVE') fail('To take real payments, type GO LIVE in the live-mode confirmation box.')
    const live = await loadRevision(payload, final.creds.stripe.live.revisionId)
    if (!live || !live.verifiedAt || !live.lastTestOk) fail('Run a successful connection test on the saved live credentials before going live.')
  }
  if (data?.stripe) data.stripe = { ...data.stripe, liveConfirm: '' }

  // ---- audit (no secrets) ----
  const diff = (name: string, a: unknown, b: unknown, fmt: (v: any) => string = String) => { if (a !== b) audit.push({ action: 'setting_changed', summary: `${name}: ${fmt(a)} → ${fmt(b)}` }) }
  if (prev.methodOrder.join() !== final.methodOrder.join()) audit.push({ action: 'setting_changed', summary: `Checkout method order: ${prev.methodOrder.join(', ')} → ${final.methodOrder.join(', ')}` })
  diff('Master payment switch', prev.paymentsEnabled, final.paymentsEnabled, onOff)
  diff('Active online gateway', prev.activeOnlineProvider, final.activeOnlineProvider)
  diff('Legacy environment checkout', prev.legacyEnvCheckout, final.legacyEnvCheckout, onOff)
  diff('Stripe mode', prev.stripe.mode, final.stripe.mode)
  diff('Stripe enabled', prev.stripe.enabled, final.stripe.enabled, onOff)
  diff('Stripe shown at checkout', prev.stripe.displayEnabled, final.stripe.displayEnabled, onOff)
  diff('Razorpay mode', prev.razorpay.mode, final.razorpay.mode)
  diff('Razorpay enabled', prev.razorpay.enabled, final.razorpay.enabled, onOff)
  diff('Razorpay shown at checkout', prev.razorpay.displayEnabled, final.razorpay.displayEnabled, onOff)
  diff('Direct UPI QR enabled', prev.upi.enabled, final.upi.enabled, onOff)
  diff('Direct UPI QR shown at checkout', prev.upi.displayEnabled, final.upi.displayEnabled, onOff)
  if (JSON.stringify(prev.unavailable) !== JSON.stringify(final.unavailable)) audit.push({ action: 'setting_changed', summary: 'Unavailable-checkout message or contact button changed' })
  if (prev.upi.upiId !== final.upi.upiId || prev.upi.payeeName !== final.upi.payeeName) audit.push({ action: 'setting_changed', summary: 'Direct UPI payee details changed' })
  ;(req.context as any).paymentAuditEntries = [...(((req.context as any).paymentAuditEntries as any[]) || []), ...audit.map((a) => ({ ...a, actor }))]
  return data
}

export async function paymentSettingsAfterChange({ doc, req }: any) {
  const entries = ((req.context as any)?.paymentAuditEntries as any[]) || []
  ;(req.context as any).paymentAuditEntries = []
  for (const e of entries) await recordAudit(req.payload, req, e.actor, e.summary, e.action, e.details)
  return doc
}
