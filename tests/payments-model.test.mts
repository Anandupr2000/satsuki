// PAY-01 pure tests: no database, no network. Run: node --import tsx --test tests/payments-model.test.mts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  PAYMENT_DEFAULTS, buildPublicView, computeAvailability, isAllowedQrMime, isValidUpiId, normalizeSettings,
  normalizeOrder, safeUrl, summarizeCheckout, sessionIdMode, sortedMethodIds, stripeKeyMode, unavailableContent, validateCredentialFormat,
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
    upi: { enabled: true, displayEnabled: true, payeeName: 'Satsuki' }, // no UPI ID yet: incomplete
  })
  const a = computeAvailability(previewOnly, NO_LEGACY)
  assert.equal(a.methods.razorpay.configured, true)
  assert.equal(a.methods.razorpay.ready, false) // configured is not executable
  assert.equal(a.methods.upi_qr.configured, false)
  assert.equal(a.methods.upi_qr.ready, false)
  assert.equal(a.checkoutAvailable, false)
  const upiOnly = computeAvailability(ready({ stripe: { enabled: false }, upi: { enabled: true, displayEnabled: true, payeeName: 'Satsuki', upiId: 'satsuki@okbank' } }), NO_LEGACY)
  assert.equal(upiOnly.methods.upi_qr.ready, true) // direct UPI QR is executable once complete
  assert.deepEqual(upiOnly.checkoutMethods, ['upi_qr'])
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
  assert.deepEqual(pub.methods.map((m) => m.state), ['ready', 'ready', 'coming_soon'])
  assert.deepEqual(pub.methods.map((m) => m.selectable), [true, true, false])
  assert.equal(pub.defaultMethod, 'upi_qr') // UPI is first in the order and now ready
  const text = JSON.stringify(pub)
  for (const bad of ['Secret Payee', 'secret@okbank', 'qr.png', 'revision', 'secretKey', 'webhook', 'mode']) assert.ok(!text.includes(bad), bad)
  const prev = buildPublicView(s, a, true, '/contact')
  assert.deepEqual(prev.methods.map((m) => m.selectable), [true, true, true]) // visual selection only
  assert.equal(prev.methods[0].qrPreviewUrl, '/api/media/file/qr.png') // preview only; the public view above had none
  assert.equal(prev.defaultMethod, 'upi_qr') // preview never makes a non-ready method the payable default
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

test('method order comes from the drag-and-drop list; bad rows are repaired, never lost', () => {
  assert.deepEqual(normalizeOrder(undefined), ['upi_qr', 'stripe', 'razorpay'])
  assert.deepEqual(normalizeOrder([{ method: 'razorpay' }, { method: 'stripe' }]), ['razorpay', 'stripe', 'upi_qr'])
  assert.deepEqual(normalizeOrder([{ method: 'stripe' }, { method: 'stripe' }, { method: 'nope' }, 'upi_qr']), ['stripe', 'upi_qr', 'razorpay'])
  const s = ready({ methodOrder: [{ method: 'stripe' }, { method: 'upi_qr' }, { method: 'razorpay' }], upi: { displayEnabled: true } })
  assert.deepEqual(sortedMethodIds(s), ['stripe', 'upi_qr', 'razorpay'])
  assert.deepEqual(buildPublicView(s, computeAvailability(s, NO_LEGACY), false, '').methods.map((m) => m.id), ['stripe', 'upi_qr'])
})

test('UPI helpers: link, UTR, details validation', async () => {
  const { buildUpiUri, parseUtr, maskUtr, validateDetails } = await import('../src/lib/upi.ts')
  const uri = buildUpiUri({ upiId: 'satsuki@okaxis', payeeName: 'Satsuki & Co', amount: 1499, orderNumber: 'SAT-1-ABC' })
  assert.match(uri, /^upi:\/\/pay\?pa=satsuki%40okaxis&pn=Satsuki%20%26%20Co&am=1499\.00&cu=INR&tn=Order%20SAT-1-ABC&tr=SAT-1-ABC$/)
  assert.equal(parseUtr('4251 8765 4321'), '425187654321'); assert.equal(parseUtr('12345'), null); assert.equal(parseUtr('12345678901a'), null); assert.equal(parseUtr(5 as any), null)
  assert.equal(maskUtr('425187654321'), '••••••••4321')
  const ok = validateDetails({ name: ' Asha  K ', email: 'ASHA@Example.org', phone: '+91 98765-43210', line1: '12 Lake Rd', city: 'Kochi', state: 'Kerala', postalCode: '682001' })
  assert.ok(ok.ok && ok.value.phone === '+919876543210' && ok.value.email === 'asha@example.org' && ok.value.name === 'Asha K')
  for (const bad of [{ phone: '12345' }, { email: 'nope' }, { postalCode: '012345' }, { name: '' }, { line1: 'x' }]) {
    assert.equal(validateDetails({ name: 'Asha K', email: 'a@b.co', phone: '9876543210', line1: '12 Lake Rd', city: 'Kochi', state: 'Kerala', postalCode: '682001', ...bad }).ok, false)
  }
})

test('UPI hold settings: bounds, and 0 means never expire after a reference', () => {
  assert.equal(normalizeSettings({}).upi.verifyHoldHours, 24)
  assert.equal(normalizeSettings({ upi: { verifyHoldHours: 0 } }).upi.verifyHoldHours, 0)
  assert.equal(normalizeSettings({ upi: { verifyHoldHours: 9999 } }).upi.verifyHoldHours, 720)
  assert.equal(normalizeSettings({ upi: { payHoldMinutes: 1 } }).upi.payHoldMinutes, 10)
  assert.equal(normalizeSettings({}).upi.payHoldMinutes, 30)
})

test('screenshots: real image content only; proof mode defaults', async () => {
  const { sniffImage } = await import('../src/lib/upiProof.ts')
  assert.equal(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0]))?.ext, 'png')
  assert.equal(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0]))?.mime, 'image/jpeg')
  assert.equal(sniffImage(new TextEncoder().encode('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '))?.ext, 'webp')
  for (const bad of ['<svg xmlns="http://www.w3.org/2000/svg"/>', '<?php echo 1;', 'GIF89a......', '']) assert.equal(sniffImage(new TextEncoder().encode(bad)), null)
  assert.equal(normalizeSettings({}).upi.proofMode, 'optional')
  assert.equal(normalizeSettings({ upi: { proofMode: 'required' } }).upi.proofMode, 'required')
  assert.equal(normalizeSettings({ upi: { proofMode: 'bogus' } }).upi.proofMode, 'optional')
})

// ---- the "active online gateway" choice and the dashboard summary ----
const upiOn = { upi: { enabled: true, displayEnabled: true, payeeName: 'Satsuki', upiId: 'satsuki@okaxis' } }

test('gateway choice "none" is kept; anything else unknown still falls back to Stripe', () => {
  assert.equal(normalizeSettings({ activeOnlineProvider: 'none' }).activeOnlineProvider, 'none')
  assert.equal(normalizeSettings({ activeOnlineProvider: 'razorpay' }).activeOnlineProvider, 'razorpay')
  assert.equal(normalizeSettings({ activeOnlineProvider: 'bogus' }).activeOnlineProvider, 'stripe')
})

test('with no online gateway, Direct UPI QR is the only live method and neither gateway is offered', () => {
  const a = computeAvailability(normalizeSettings({ activeOnlineProvider: 'none', legacyEnvCheckout: false, ...upiOn }), NO_LEGACY)
  assert.deepEqual(a.checkoutMethods, ['upi_qr'])
  assert.equal(a.methods.stripe.ready, false); assert.equal(a.methods.razorpay.ready, false)
  assert.equal(a.methods.upi_qr.ready, true)
  assert.deepEqual(summarizeCheckout(a), { labels: ['Direct UPI QR'], state: 'live' })
})

test('the summary reports what checkout can really use, not the saved choice', () => {
  // Stripe is the saved gateway but has no credentials: it is NOT reported as live.
  const noCreds = computeAvailability(normalizeSettings({ activeOnlineProvider: 'stripe', legacyEnvCheckout: false, ...upiOn }), NO_LEGACY)
  assert.deepEqual(summarizeCheckout(noCreds).labels, ['Direct UPI QR'])
  // Nothing configured at all.
  assert.deepEqual(summarizeCheckout(computeAvailability(normalizeSettings({ legacyEnvCheckout: false }), NO_LEGACY)), { labels: [], state: 'none' })
  // Stripe configured and active, UPI also live: both, in the shoppers' order.
  const both = computeAvailability(ready({ activeOnlineProvider: 'stripe', ...upiOn }), NO_LEGACY)
  assert.deepEqual(summarizeCheckout(both).labels, ['Direct UPI QR', 'Stripe'])
  // Master switch off wins over everything.
  assert.deepEqual(summarizeCheckout(computeAvailability(ready({ paymentsEnabled: false, ...upiOn }), NO_LEGACY)), { labels: [], state: 'off' })
})
