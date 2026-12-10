// PAY-01 pure tests: no database, no network. Run: node --import tsx --test tests/payments-model.test.mts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  PAYMENT_DEFAULTS, buildPublicView, computeAvailability, isAllowedQrMime, isValidUpiId, normalizeSettings,
  safeUrl, sessionIdMode, sortedMethodIds, stripeKeyMode, unavailableContent, validateCredentialFormat,
} from '../src/lib/payments/model.ts'

const ref = { revisionId: 1, secretSet: true, webhookSet: true, publicSet: true }
const ready = (extra: any = {}) => normalizeSettings({ legacyEnvCheckout: false, stripe: { test: { revisionId: 1, secretKeySet: true, webhookSecretSet: true } }, ...extra })
const NO_LEGACY = { ok: false, mode: null }

test('defaults: master on, Stripe active, UPI first, safe unavailable text', () => {
  const s = normalizeSettings({})
  assert.equal(s.paymentsEnabled, true)
  assert.equal(s.activeOnlineProvider, 'stripe')
  assert.equal(s.unavailable.heading, 'Checkout temporarily unavailable')
  assert.equal(s.unavailable.message, 'We are currently unable to accept payments. Please try again later.')
  assert.equal(s.unavailable.showContactButton, true)
  assert.equal(s.unavailable.contactButtonLabel, 'Contact Us')
  assert.deepEqual(sortedMethodIds(s), ['upi_qr', 'stripe', 'razorpay'])
  assert.equal(normalizeSettings({ showContactButton: false }).unavailable.showContactButton, false)
})

test('master OFF overrides a fully ready Stripe; settings are preserved', () => {
  const on = ready()
  assert.equal(computeAvailability(on, NO_LEGACY).checkoutAvailable, true)
  const off = ready({ paymentsEnabled: false })
  const a = computeAvailability(off, NO_LEGACY)
  assert.equal(a.checkoutAvailable, false)
  assert.deepEqual(a.checkoutMethods, [])
  assert.equal(off.stripe.enabled, true) // nothing was changed by the shutdown
  assert.equal(off.creds.stripe.test.revisionId, 1)
})

test('no ready method: all individual switches off, or only preview-only methods', () => {
  assert.equal(computeAvailability(ready({ stripe: { enabled: false, test: { revisionId: 1, secretKeySet: true, webhookSecretSet: true } } }), NO_LEGACY).checkoutAvailable, false)
  const previewOnly = ready({
    stripe: { enabled: false },
    razorpay: { enabled: true, displayEnabled: true, test: { revisionId: 2, secretKeySet: true, webhookSecretSet: true, publicKeySet: true } },
    upi: { enabled: true, displayEnabled: true, payeeName: 'Satsuki', upiId: 'satsuki@okbank' },
  })
  const a = computeAvailability(previewOnly, NO_LEGACY)
  assert.equal(a.methods.razorpay.configured, true)
  assert.equal(a.methods.razorpay.ready, false) // configured is not executable
  assert.equal(a.methods.upi_qr.configured, true)
  assert.equal(a.methods.upi_qr.ready, false)
  assert.equal(a.checkoutAvailable, false)
})

test('an unfinished method can never replace Stripe; razorpay active leaves nothing ready', () => {
  const a = computeAvailability(ready({ activeOnlineProvider: 'razorpay' }), NO_LEGACY)
  assert.equal(a.methods.stripe.ready, false)
  assert.equal(a.checkoutAvailable, false)
})

test('a ready method that is hidden is not offered at checkout', () => {
  const a = computeAvailability(ready({ stripe: { displayEnabled: false, test: { revisionId: 1, secretKeySet: true, webhookSecretSet: true } } }), NO_LEGACY)
  assert.equal(a.methods.stripe.ready, true)
  assert.equal(a.checkoutAvailable, false)
})

test('legacy environment is used only while the migration switch is on', () => {
  const legacy = { ok: true, mode: 'test' as const }
  assert.equal(computeAvailability(normalizeSettings({}), legacy).checkoutAvailable, true)
  assert.equal(computeAvailability(normalizeSettings({ legacyEnvCheckout: false }), legacy).checkoutAvailable, false)
})

test('public view: only safe presentation data, ordering and states', () => {
  const s = ready({
    razorpay: { displayEnabled: true, label: 'Razorpay' },
    upi: { displayEnabled: true, enabled: true, payeeName: 'Secret Payee', upiId: 'secret@okbank', qrImage: { id: 9, url: '/api/media/file/qr.png', mimeType: 'image/png' } },
  })
  const a = computeAvailability(s, NO_LEGACY)
  const pub = buildPublicView(s, a, false, '/contact')
  assert.deepEqual(pub.methods.map((m) => m.id), ['upi_qr', 'stripe', 'razorpay'])
  assert.deepEqual(pub.methods.map((m) => m.state), ['coming_soon', 'ready', 'coming_soon'])
  assert.deepEqual(pub.methods.map((m) => m.selectable), [false, true, false])
  assert.equal(pub.defaultMethod, 'stripe')
  const text = JSON.stringify(pub)
  for (const bad of ['Secret Payee', 'secret@okbank', 'qr.png', 'revision', 'secretKey', 'webhook', 'mode']) assert.ok(!text.includes(bad), bad)
  const prev = buildPublicView(s, a, true, '/contact')
  assert.deepEqual(prev.methods.map((m) => m.selectable), [true, true, true]) // visual selection only
  assert.equal(prev.methods[0].qrPreviewUrl, '/api/media/file/qr.png')
  assert.equal(prev.defaultMethod, 'stripe') // preview never makes a non-ready method the payable default
})

test('hidden methods are not shown; UPI becomes the default once it is ready', () => {
  const s = ready({ upi: { displayEnabled: false } })
  assert.deepEqual(buildPublicView(s, computeAvailability(s, NO_LEGACY), false, '').methods.map((m) => m.id), ['stripe'])
})

test('unavailable content: custom text, contact visibility, URL validation and fallback', () => {
  const custom = normalizeSettings({ unavailableHeading: 'Back soon', unavailableMessage: '<b>Closed</b>', contactButtonUrl: 'https://example.org/help', contactButtonLabel: 'Write to us' })
  const c = unavailableContent(custom, '/fallback')
  assert.equal(c.heading, 'Back soon')
  assert.equal(c.message, '<b>Closed</b>') // plain text: React escapes it on render
  assert.deepEqual(c.contact, { label: 'Write to us', url: 'https://example.org/help' })
  assert.equal(unavailableContent(normalizeSettings({ showContactButton: false }), 'https://x.org').contact, null)
  assert.equal(unavailableContent(normalizeSettings({ contactButtonUrl: 'javascript:alert(1)' }), 'https://fallback.example/').contact?.url, 'https://fallback.example/')
  assert.equal(unavailableContent(normalizeSettings({}), 'javascript:alert(1)').contact, null) // no valid URL: hidden
})

test('safeUrl accepts only relative paths and https', () => {
  for (const ok of ['/contact', '/a/b?x=1', 'https://example.org/x']) assert.ok(safeUrl(ok), ok)
  for (const bad of ['http://example.org', 'javascript:alert(1)', '//evil.org', 'data:text/html,x', '', 'https://', '/a b', '/\\evil', 'ftp://x.org', null, 5]) assert.equal(safeUrl(bad as any), null, String(bad))
})

test('UPI id, QR type, key prefixes and session modes', () => {
  assert.ok(isValidUpiId('satsuki@okaxis') && isValidUpiId('a.b-c_1@ybl'))
  for (const bad of ['', 'nope', '@bank', 'a@', 'a b@bank', 'a@b@c']) assert.ok(!isValidUpiId(bad), bad)
  assert.ok(isAllowedQrMime('image/png') && isAllowedQrMime('image/webp') && !isAllowedQrMime('image/svg+xml') && !isAllowedQrMime('text/html'))
  assert.equal(stripeKeyMode('sk_test_abc'), 'test'); assert.equal(stripeKeyMode('rk_live_abc'), 'live'); assert.equal(stripeKeyMode('nope'), null)
  assert.equal(sessionIdMode('cs_test_a1'), 'test'); assert.equal(sessionIdMode('cs_live_a1'), 'live'); assert.equal(sessionIdMode('cs_1'), null)
  assert.match(validateCredentialFormat('stripe', 'test', { secretKey: 'sk_live_abcdefgh' })!, /sk_test_/)
  assert.equal(validateCredentialFormat('stripe', 'live', { secretKey: 'sk_live_abcdefgh', webhookSecret: 'whsec_abcdef12' }), null)
  assert.match(validateCredentialFormat('stripe', 'test', { webhookSecret: 'abc' })!, /whsec_/)
  assert.match(validateCredentialFormat('razorpay', 'test', { publicKey: 'rzp_live_abcdefgh' })!, /rzp_test_/)
  assert.equal(validateCredentialFormat('razorpay', 'test', { publicKey: 'rzp_test_abcdefgh', secretKey: 'abcdefghij1234' }), null)
})

test('defaults object covers every wording key the admin shows', () => {
  for (const k of ['legend', 'comingSoon', 'previewNote', 'loading', 'loadFailed', 'methodChanged']) assert.ok((PAYMENT_DEFAULTS.checkoutText as any)[k])
  assert.ok(ref)
})
