// PAY-01: pure payment-configuration logic (no database, no secrets, no server-only imports).
// Shared by the admin hooks, the checkout gate, the public API and the tests.

export type Mode = 'test' | 'live'
export type MethodId = 'upi_qr' | 'stripe' | 'razorpay'
export type Provider = 'stripe' | 'razorpay'
/** The online gateway choice. `none` = no online gateway; Direct UPI QR is a separate method and does not depend on this. */
export type ActiveGateway = Provider | 'none'
export const MODES: Mode[] = ['test', 'live']
export const METHOD_IDS: MethodId[] = ['upi_qr', 'stripe', 'razorpay']

/** What each method can do TODAY. Only Stripe executes payments in this phase. */
export const CAPABILITIES: Record<MethodId, { label: string; executable: boolean; kind: 'online' | 'direct' }> = {
  stripe: { label: 'Stripe', executable: true, kind: 'online' },
  razorpay: { label: 'Razorpay', executable: false, kind: 'online' },
  upi_qr: { label: 'Direct UPI QR', executable: true, kind: 'direct' },
}

export const DEFAULT_METHOD_ORDER: MethodId[] = ['upi_qr', 'stripe', 'razorpay']

export const PAYMENT_DEFAULTS = {
  paymentsEnabled: true,
  activeOnlineProvider: 'stripe' as Provider,
  // Migration only: while true, new checkouts may use the legacy STRIPE_* environment variables.
  legacyEnvCheckout: true,
  unavailable: {
    heading: 'Checkout temporarily unavailable',
    message: 'We are currently unable to accept payments. Please try again later.',
    showContactButton: true,
    contactButtonLabel: 'Contact Us',
    contactButtonUrl: '',
  },
  checkoutText: {
    legend: 'Payment method',
    comingSoon: 'Coming soon',
    previewNote: 'Preview only. This method cannot take payment yet.',
    loading: 'Checking payment options',
    loadFailed: 'We could not check payment options. Please try again.',
    methodChanged: 'The payment method you chose is no longer available. Please choose another.',
  },
  stripe: { enabled: true, displayEnabled: true, label: 'Card, UPI and net banking', description: 'Pay securely on Stripe.', mode: 'test' as Mode },
  razorpay: { enabled: false, displayEnabled: false, label: 'Razorpay', description: 'Cards, UPI and net banking through Razorpay.', mode: 'test' as Mode },
  upi: { enabled: false, displayEnabled: false, label: 'Pay by UPI QR', description: 'Scan a QR code with any UPI app.', payeeName: '', upiId: '', instructions: '', verifyHoldHours: 24, payHoldMinutes: 30, proofMode: 'optional' as 'off' | 'optional' | 'required' },
  upiPage: {
    heading: 'Pay with UPI',
    scanHelp: 'Scan this QR code with any UPI app. The amount and order number are already filled in.',
    openAppLabel: 'Open my UPI app',
    referenceLabel: 'UPI transaction ID (UTR)',
    referenceHelp: 'After paying, open the payment details in your UPI app and enter the 12-digit UPI transaction ID (also called UTR or reference number). In Google Pay use the "UPI transaction ID", not the "Google transaction ID".',
    submitLabel: 'I have paid',
    receivedHeading: 'Payment reference received',
    receivedBody: 'We will confirm your order once we see the payment in our bank account. This can take some time.',
    expiredNote: 'This payment window has ended. If you already paid, contact us with your order number.',
  },
}

export type CredRef = { revisionId: number | null; secretSet: boolean; webhookSet: boolean; publicSet: boolean }
type MethodBase = { enabled: boolean; displayEnabled: boolean; label: string; description: string }
export type Settings = {
  /** Shopper-facing order, set by dragging rows in the CMS. Always contains every method exactly once. */
  methodOrder: MethodId[]
  paymentsEnabled: boolean
  activeOnlineProvider: ActiveGateway
  legacyEnvCheckout: boolean
  unavailable: typeof PAYMENT_DEFAULTS.unavailable
  checkoutText: typeof PAYMENT_DEFAULTS.checkoutText
  upiPage: typeof PAYMENT_DEFAULTS.upiPage
  stripe: MethodBase & { mode: Mode }
  razorpay: MethodBase & { mode: Mode }
  upi: MethodBase & { payeeName: string; upiId: string; instructions: string; verifyHoldHours: number; payHoldMinutes: number; proofMode: 'off' | 'optional' | 'required'; qrImage: { id: number; url: string; mimeType: string } | null }
  creds: Record<Provider, Record<Mode, CredRef>>
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const str = (v: unknown, d: string) => (typeof v === 'string' && v.trim() ? v.trim() : d)
const bool = (v: unknown, d: boolean) => (typeof v === 'boolean' ? v : d)
/** Accepts CMS array rows ({method}) or plain ids; drops unknown/duplicate entries and appends any missing method. */
export function normalizeOrder(raw: unknown): MethodId[] {
  const out: MethodId[] = []
  if (Array.isArray(raw)) {
    for (const r of raw) {
      const id = typeof r === 'string' ? r : (r as any)?.method
      if ((METHOD_IDS as string[]).includes(id) && !out.includes(id)) out.push(id)
    }
  }
  for (const id of DEFAULT_METHOD_ORDER) if (!out.includes(id)) out.push(id)
  return out
}
const mode = (v: unknown, d: Mode): Mode => (v === 'live' || v === 'test' ? v : d)
const ref = (raw: any): CredRef => ({
  revisionId: Number.isInteger(raw?.revisionId) && raw.revisionId > 0 ? raw.revisionId : null,
  secretSet: raw?.secretKeySet === true,
  webhookSet: raw?.webhookSecretSet === true,
  publicSet: raw?.publicKeySet === true,
})

/** Fills every gap with its default, so a never-saved or partly saved global behaves predictably. */
export function normalizeSettings(raw: any): Settings {
  const D = PAYMENT_DEFAULTS
  const t = raw?.checkoutText
  const method = (key: 'stripe' | 'razorpay'): MethodBase & { mode: Mode } => {
    const r = raw?.[key]
    const d = D[key]
    return { enabled: bool(r?.enabled, d.enabled), displayEnabled: bool(r?.displayEnabled, d.displayEnabled), label: str(r?.label, d.label),
      description: str(r?.description, d.description), mode: mode(r?.mode, d.mode) }
  }
  const upi = raw?.upi
  const qr = upi?.qrImage && typeof upi.qrImage === 'object' ? upi.qrImage : null
  return {
    methodOrder: normalizeOrder(raw?.methodOrder),
    paymentsEnabled: bool(raw?.paymentsEnabled, D.paymentsEnabled),
    activeOnlineProvider: raw?.activeOnlineProvider === 'razorpay' ? 'razorpay' : raw?.activeOnlineProvider === 'none' ? 'none' : 'stripe',
    legacyEnvCheckout: bool(raw?.legacyEnvCheckout, D.legacyEnvCheckout),
    unavailable: {
      heading: str(raw?.unavailableHeading, D.unavailable.heading),
      message: str(raw?.unavailableMessage, D.unavailable.message),
      showContactButton: bool(raw?.showContactButton, D.unavailable.showContactButton),
      contactButtonLabel: str(raw?.contactButtonLabel, D.unavailable.contactButtonLabel),
      contactButtonUrl: typeof raw?.contactButtonUrl === 'string' ? raw.contactButtonUrl.trim() : '',
    },
    checkoutText: {
      legend: str(t?.legend, D.checkoutText.legend), comingSoon: str(t?.comingSoon, D.checkoutText.comingSoon),
      previewNote: str(t?.previewNote, D.checkoutText.previewNote), loading: str(t?.loading, D.checkoutText.loading),
      loadFailed: str(t?.loadFailed, D.checkoutText.loadFailed), methodChanged: str(t?.methodChanged, D.checkoutText.methodChanged),
    },
    upiPage: Object.fromEntries(Object.entries(D.upiPage).map(([k, d]) => [k, str(raw?.upiPage?.[k], d)])) as typeof D.upiPage,
    stripe: method('stripe'),
    razorpay: method('razorpay'),
    upi: {
      enabled: bool(upi?.enabled, D.upi.enabled), displayEnabled: bool(upi?.displayEnabled, D.upi.displayEnabled),
      label: str(upi?.label, D.upi.label), description: str(upi?.description, D.upi.description),
      payeeName: str(upi?.payeeName, ''), upiId: str(upi?.upiId, ''), instructions: str(upi?.instructions, ''),
      verifyHoldHours: Math.min(720, Math.max(0, Math.round(num(upi?.verifyHoldHours, D.upi.verifyHoldHours)))), // 0 = never expire after a reference is sent
      proofMode: upi?.proofMode === 'off' || upi?.proofMode === 'required' ? upi.proofMode : 'optional',
      payHoldMinutes: Math.min(1440, Math.max(10, Math.round(num(upi?.payHoldMinutes, D.upi.payHoldMinutes)))),
      qrImage: qr && Number.isInteger(qr.id) ? { id: qr.id, url: String(qr.url || ''), mimeType: String(qr.mimeType || '') } : null,
    },
    creds: {
      stripe: { test: ref(raw?.stripe?.test), live: ref(raw?.stripe?.live) },
      razorpay: { test: ref(raw?.razorpay?.test), live: ref(raw?.razorpay?.live) },
    },
  }
}

// ---------- validation ----------
/** Safe relative path or https URL only. Anything else returns null. */
export function safeUrl(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const u = input.trim()
  if (!u || u.length > 500 || /[\u0000-\u001f\u007f\\\s]/.test(u)) return null
  if (u.startsWith('/')) return u.startsWith('//') ? null : u
  try {
    const url = new URL(u)
    return url.protocol === 'https:' && url.hostname ? url.toString() : null
  } catch {
    return null
  }
}
export const isValidUpiId = (v: unknown) => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}@[a-zA-Z][a-zA-Z0-9]{1,31}$/.test(v)
export const ALLOWED_QR_MIME = ['image/png', 'image/jpeg', 'image/webp']
export const isAllowedQrMime = (m: unknown) => typeof m === 'string' && ALLOWED_QR_MIME.includes(m.toLowerCase())

export const stripeKeyMode = (k: string): Mode | null => (/^(sk|rk)_test_/.test(k) ? 'test' : /^(sk|rk)_live_/.test(k) ? 'live' : null)
export const sessionIdMode = (id: unknown): Mode | null => (typeof id === 'string' ? (id.startsWith('cs_test_') ? 'test' : id.startsWith('cs_live_') ? 'live' : null) : null)

/** Returns an error message, or null when the values look right for this provider and mode. */
export function validateCredentialFormat(provider: Provider, m: Mode, v: { secretKey?: string; webhookSecret?: string; publicKey?: string }): string | null {
  if (provider === 'stripe') {
    if (v.secretKey && (!/^(sk|rk)_(test|live)_[A-Za-z0-9_]{6,}$/.test(v.secretKey) || stripeKeyMode(v.secretKey) !== m))
      return `The Stripe secret key must start with sk_${m}_ (or rk_${m}_ for a restricted key).`
    if (v.webhookSecret && !/^whsec_[A-Za-z0-9+/=_-]{6,}$/.test(v.webhookSecret)) return 'The Stripe webhook signing secret must start with whsec_.'
  } else {
    if (v.publicKey && !new RegExp(`^rzp_${m}_[A-Za-z0-9]{6,}$`).test(v.publicKey)) return `The Razorpay Key ID must start with rzp_${m}_.`
    if (v.secretKey && !/^[A-Za-z0-9]{10,64}$/.test(v.secretKey)) return 'The Razorpay Key Secret looks wrong (letters and digits only).'
    if (v.webhookSecret && !/^\S{6,200}$/.test(v.webhookSecret)) return 'The Razorpay webhook secret looks wrong (no spaces).'
  }
  return null
}

// ---------- availability ----------
export type LegacyStripe = { ok: boolean; mode: Mode | null }
export type MethodState = { id: MethodId; configured: boolean; enabled: boolean; displayEnabled: boolean; executable: boolean; ready: boolean; reason: string }
export type Availability = {
  master: boolean
  methods: Record<MethodId, MethodState>
  /** Ready AND shown to shoppers: the only methods a checkout may use. */
  checkoutMethods: MethodId[]
  checkoutAvailable: boolean
}

export function computeAvailability(s: Settings, legacy: LegacyStripe): Availability {
  const stripeCfg = s.legacyEnvCheckout ? legacy.ok : s.creds.stripe[s.stripe.mode].secretSet && s.creds.stripe[s.stripe.mode].webhookSet
  const rz = s.creds.razorpay[s.razorpay.mode]
  const upiCfg = Boolean(s.upi.payeeName) && isValidUpiId(s.upi.upiId)
  const mk = (id: MethodId, cfg: boolean, enabled: boolean, display: boolean, extra: boolean, why: string): MethodState => {
    const executable = CAPABILITIES[id].executable
    const reason = !s.paymentsEnabled ? 'Payments are switched off (master switch)' : !enabled ? 'Method is not enabled'
      : !cfg ? 'Credentials or details are incomplete' : !executable ? 'Configuration only: payment is not available yet' : !extra ? why : ''
    return { id, configured: cfg, enabled, displayEnabled: display, executable, ready: !reason, reason }
  }
  const methods = {
    stripe: mk('stripe', stripeCfg, s.stripe.enabled, s.stripe.displayEnabled, s.activeOnlineProvider === 'stripe', 'Stripe is not the active online gateway'),
    razorpay: mk('razorpay', rz.secretSet && rz.webhookSet && rz.publicSet, s.razorpay.enabled, s.razorpay.displayEnabled, s.activeOnlineProvider === 'razorpay', 'Razorpay is not the active online gateway'),
    upi_qr: mk('upi_qr', upiCfg, s.upi.enabled, s.upi.displayEnabled, true, ''),
  }
  const order = sortedMethodIds(s)
  const checkoutMethods = order.filter((id) => methods[id].ready && methods[id].displayEnabled)
  return { master: s.paymentsEnabled, methods, checkoutMethods, checkoutAvailable: s.paymentsEnabled && checkoutMethods.length > 0 }
}

export function sortedMethodIds(s: Settings): MethodId[] {
  return [...s.methodOrder]
}

/** What staff should see at a glance: the methods a shopper can really use at checkout right now (not the saved choice). */
export function summarizeCheckout(a: Availability): { labels: string[]; state: 'live' | 'off' | 'none' } {
  if (!a.master) return { labels: [], state: 'off' }
  const labels = a.checkoutMethods.map((id) => CAPABILITIES[id].label)
  return { labels, state: labels.length ? 'live' : 'none' }
}

// ---------- public (shopper-facing) view ----------
export type PublicView = {
  checkoutAvailable: boolean
  preview: boolean
  text: Settings['checkoutText']
  unavailable: { heading: string; message: string; contact: { label: string; url: string } | null }
  methods: { id: MethodId; label: string; description: string; state: 'ready' | 'coming_soon'; selectable: boolean; qrPreviewUrl?: string }[]
  defaultMethod: MethodId | null
}

export function unavailableContent(s: Settings, fallbackUrl: unknown) {
  const url = safeUrl(s.unavailable.contactButtonUrl) || safeUrl(fallbackUrl)
  return {
    heading: s.unavailable.heading,
    message: s.unavailable.message,
    contact: s.unavailable.showContactButton && url ? { label: s.unavailable.contactButtonLabel, url } : null,
  }
}

/** Only safe presentation data. Never credentials, modes, revisions, UPI IDs or payee names. */
export function buildPublicView(s: Settings, a: Availability, preview: boolean, fallbackUrl: unknown): PublicView {
  const label = (id: MethodId) => (id === 'upi_qr' ? s.upi : id === 'stripe' ? s.stripe : s.razorpay)
  const methods = sortedMethodIds(s)
    .filter((id) => label(id).displayEnabled)
    .map((id) => {
      const ready = a.checkoutMethods.includes(id)
      return {
        id, label: label(id).label, description: label(id).description,
        state: ready ? ('ready' as const) : ('coming_soon' as const),
        selectable: ready || preview,
        // A QR is only ever shown in an admin/dev preview, never to the public.
        ...(preview && id === 'upi_qr' && s.upi.qrImage?.url && isAllowedQrMime(s.upi.qrImage.mimeType) ? { qrPreviewUrl: s.upi.qrImage.url } : {}),
      }
    })
  return {
    checkoutAvailable: a.checkoutAvailable,
    preview,
    text: s.checkoutText,
    unavailable: unavailableContent(s, fallbackUrl),
    methods,
    defaultMethod: a.checkoutMethods[0] ?? null,
  }
}
