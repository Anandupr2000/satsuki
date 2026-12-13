// T28: the bag's optional "create an account" box. Only the parts that can run without a browser are covered here:
// the checkout request body, the CMS text and its defaults, and the empty-bag render. Whether the box is visible,
// unchecked, hidden for signed-in shoppers and laid out well is checked in the browser (see PROGRESS notes).
// Run: node --import tsx --test tests/cart-account-opt-in.test.mts
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
import { startHarness } from './helpers/harness.mts'

// CartView imports CSS modules, which plain Node cannot load. Give them an empty stand-in for this test only.
register('data:text/javascript,' + encodeURIComponent(
  "export async function load(url, ctx, next) { if (url.split('?')[0].endsWith('.css')) return { format: 'module', source: 'export default new Proxy({}, { get: (_, k) => String(k) })', shortCircuit: true }; return next(url, ctx) }",
))

const h = await startHarness()
const { p } = h
after(async () => { await h.stop() })
const { buildCheckoutBody, CartView } = await import('../src/components/CartView.tsx')
const { getSite, SITE_DEFAULTS } = await import('../src/lib/site.ts')

const items = [{ id: 7, variantId: 'v1', quantity: 2 }]
const details = { name: 'Asha Menon', phone: '9876543210', email: 'asha@example.org' } as any
const send = (o: Partial<Parameters<typeof buildCheckoutBody>[0]> = {}) =>
  JSON.parse(JSON.stringify(buildCheckoutBody({ method: 'stripe', needsDetails: false, items, isSignedIn: false, createAccount: false, ...o })))

test('T28 a ticked box sends the real boolean true; an unticked box sends nothing', () => {
  const on = send({ createAccount: true })
  assert.strictEqual(on.createAccount, true)
  assert.equal(typeof on.createAccount, 'boolean')
  assert.equal('createAccount' in send({ createAccount: false }), false)
})

test('T28 a signed-in shopper never sends the opt-in, even if the state says true', () => {
  assert.equal('createAccount' in send({ isSignedIn: true, createAccount: true }), false)
})

test('T28 Stripe keeps method and items; no delivery details', () => {
  const b = send({ createAccount: true })
  assert.deepEqual(b, { method: 'stripe', createAccount: true, items })
  assert.equal('details' in b, false)
})

test('T28 UPI QR keeps method, delivery details and items alongside the opt-in', () => {
  const b = send({ method: 'upi_qr', needsDetails: true, details, createAccount: true })
  assert.deepEqual(b, { method: 'upi_qr', details, createAccount: true, items })
  assert.deepEqual(send({ method: 'upi_qr', needsDetails: true, details }), { method: 'upi_qr', details, items })
})

test('T28 the body carries no newsletter or marketing field', () => {
  const keys = Object.keys(send({ createAccount: true }))
  assert.deepEqual(keys.sort(), ['createAccount', 'items', 'method'])
})

test('T28 the checkbox text defaults are the agreed copy', async () => {
  assert.equal(SITE_DEFAULTS.text.cartAccountOptInLabel, 'Create an account for faster access to your orders')
  assert.equal(SITE_DEFAULTS.text.cartAccountOptInDescription, 'Choose this if you would like to set a password and view your orders in one place after your payment is confirmed.')
  const site = await getSite()
  assert.equal(site.text.cartAccountOptInLabel, SITE_DEFAULTS.text.cartAccountOptInLabel)
})

test('T28 CMS label and description override the defaults; empty values fall back', async () => {
  await p.updateGlobal({ slug: 'site-settings', data: { text: { cartAccountOptInLabel: 'Make me an account', cartAccountOptInDescription: 'Set a password later.' } } })
  let site = await getSite()
  assert.equal(site.text.cartAccountOptInLabel, 'Make me an account')
  assert.equal(site.text.cartAccountOptInDescription, 'Set a password later.')
  await p.updateGlobal({ slug: 'site-settings', data: { text: { cartAccountOptInLabel: '', cartAccountOptInDescription: '' } } })
  site = await getSite()
  assert.equal(site.text.cartAccountOptInLabel, SITE_DEFAULTS.text.cartAccountOptInLabel)
  assert.equal(site.text.cartAccountOptInDescription, SITE_DEFAULTS.text.cartAccountOptInDescription)
})

test('T28 an empty bag shows no checkbox, and rendering creates no account', async () => {
  const { renderToString } = await import('react-dom/server')
  const { createElement } = await import('react')
  const { SiteProvider } = await import('../src/components/SiteProvider.tsx')
  const { CartProvider } = await import('../src/components/CartProvider.tsx')
  const before = (await p.find({ collection: 'customers', limit: 1, depth: 0 })).totalDocs
  const site: any = await getSite()
  const html = renderToString(createElement(SiteProvider, { site, children: createElement(CartProvider, { children: createElement(CartView, { isSignedIn: false }) } as any) } as any))
  assert.equal(html.includes('type="checkbox"'), false)
  assert.ok(html.includes(site.text.cartEmpty))
  assert.equal((await p.find({ collection: 'customers', limit: 1, depth: 0 })).totalDocs, before)
})
