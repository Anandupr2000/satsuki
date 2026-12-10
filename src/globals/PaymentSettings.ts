import type { Field, GlobalConfig } from 'payload'
import { adminOnly } from '../lib/access'
import { PAYMENT_DEFAULTS as D } from '../lib/payments/model'
import { paymentSettingsAfterChange, paymentSettingsBeforeChange } from '../lib/payments/settingsHooks'

// Secret inputs are write-only: the save hook encrypts them into a credential revision and stores nothing here.
// Every read (REST, GraphQL, admin) returns them blank. Only administrators may read or change this global.
const secret = (name: string, label: string, description: string): Field => ({
  name, label, type: 'text',
  admin: { description, autoComplete: 'new-password' },
  hooks: { afterRead: [({ value }) => (value ? '' : value)] },
})
const flag = (name: string, label: string): Field => ({ name, label, type: 'checkbox', defaultValue: false, admin: { readOnly: true, description: 'Shows whether a value is saved. The value itself is never shown.' } })

const credSet = (provider: 'stripe' | 'razorpay', mode: 'test' | 'live'): Field => {
  const name = provider === 'stripe' ? 'Stripe' : 'Razorpay'
  return {
    name: mode, type: 'group', label: mode === 'test' ? 'Test mode credentials' : 'Live mode credentials',
    fields: [
      ...(provider === 'razorpay' ? ([{ name: 'publicKey', label: 'Key ID', type: 'text', admin: { description: `Starts with rzp_${mode}_. Not secret.` } }, flag('publicKeySet', 'Key ID saved')] as Field[]) : []),
      secret('secretKey', provider === 'stripe' ? 'Secret API key' : 'Key secret', `${name} ${mode} key. Leave blank to keep the saved one.`),
      flag('secretKeySet', 'Secret saved'),
      secret('webhookSecret', 'Webhook signing secret', provider === 'stripe' ? 'Starts with whsec_. From the webhook endpoint in your Stripe dashboard. Leave blank to keep the saved one.' : 'Set in the Razorpay dashboard. Leave blank to keep the saved one.'),
      flag('webhookSecretSet', 'Webhook secret saved'),
      { name: 'revisionId', type: 'number', admin: { readOnly: true, description: 'Which saved credential revision new checkouts use. Set by the server.' } },
      { name: 'clear', label: `Remove saved ${mode} credentials`, type: 'checkbox', defaultValue: false, admin: { description: 'Stops using them. Older revisions are kept for unfinished payments.' } },
      { name: 'clearConfirm', label: 'Type CLEAR to confirm removal', type: 'text' },
    ],
  }
}

const presentation = (d: { label: string; description: string; order: number }): Field[] => [
  { name: 'enabled', label: 'Enabled (accept payments with this method)', type: 'checkbox', defaultValue: false },
  { name: 'displayEnabled', label: 'Show at checkout', type: 'checkbox', defaultValue: false },
  { name: 'label', label: 'Shopper-facing name', type: 'text', defaultValue: d.label },
  { name: 'description', label: 'Shopper-facing description', type: 'textarea', defaultValue: d.description },
  { name: 'order', label: 'Display order (lowest first)', type: 'number', defaultValue: d.order, admin: { description: 'Direct UPI QR is first by default.' } },
]

export const PaymentSettings: GlobalConfig = {
  slug: 'payment-settings',
  label: 'Payment settings',
  graphQL: false,
  admin: { group: 'Payments', description: 'Payment gateways and checkout. Administrators only. Secrets are encrypted and never shown again after saving.' },
  access: { read: adminOnly, update: adminOnly },
  hooks: { beforeChange: [paymentSettingsBeforeChange], afterChange: [paymentSettingsAfterChange] },
  fields: [
    { type: 'tabs', tabs: [
      { label: 'Status and tests', fields: [{ name: 'paymentPanel', type: 'ui', admin: { components: { Field: '/components/admin/PaymentPanel#PaymentPanel' } } }] },
      { label: 'Checkout', fields: [
        { name: 'paymentsEnabled', label: 'Accept payments (master switch)', type: 'checkbox', defaultValue: D.paymentsEnabled,
          admin: { description: 'GLOBAL SHUTDOWN. When off, no new checkout can start, whatever each method below says. Your saved settings and credentials are kept; existing unfinished payments, webhooks, expiry and tracking keep working.' } },
        { name: 'activeOnlineProvider', label: 'Active online gateway', type: 'select', defaultValue: D.activeOnlineProvider,
          options: [{ label: 'Stripe', value: 'stripe' }, { label: 'Razorpay (configuration only, cannot take payments yet)', value: 'razorpay' }],
          admin: { description: 'Only one online gateway is active. The store never switches gateway by itself.' } },
        { name: 'legacyEnvCheckout', label: 'TEMPORARY: use the old STRIPE_* environment variables for new checkouts', type: 'checkbox', defaultValue: D.legacyEnvCheckout,
          admin: { description: 'Migration switch. Save your Stripe credentials below (or run npm run payments:import-env), then untick this. After that, environment keys are never used for new checkouts.' } },
        { name: 'unavailableHeading', label: 'Unavailable heading', type: 'text', defaultValue: D.unavailable.heading },
        { name: 'unavailableMessage', label: 'Unavailable message', type: 'textarea', defaultValue: D.unavailable.message },
        { name: 'showContactButton', label: 'Show contact button when unavailable', type: 'checkbox', defaultValue: D.unavailable.showContactButton },
        { name: 'contactButtonLabel', label: 'Contact button label', type: 'text', defaultValue: D.unavailable.contactButtonLabel },
        { name: 'contactButtonUrl', label: 'Contact button link', type: 'text', admin: { description: 'A path on this site (/…) or an https:// address. Leave blank to use the contact link from Account settings.' } },
        { name: 'checkoutText', label: 'Checkout wording', type: 'group', fields: Object.entries(D.checkoutText).map(([n, v]) => ({ name: n, type: 'text', defaultValue: v }) as Field) },
      ] },
      { label: 'Stripe', fields: [{ name: 'stripe', type: 'group', fields: [
        ...presentation(D.stripe).map((f: any) => (f.name === 'enabled' || f.name === 'displayEnabled' ? { ...f, defaultValue: true } : f)),
        { name: 'mode', label: 'Mode', type: 'select', defaultValue: 'test', options: [{ label: 'Test (no real money)', value: 'test' }, { label: 'Live (real payments)', value: 'live' }] },
        { name: 'liveConfirm', label: 'Type GO LIVE to confirm taking real payments', type: 'text', admin: { description: 'Needed when switching to live mode or turning live checkout on. The live credentials must pass a connection test first.' } },
        credSet('stripe', 'test'), credSet('stripe', 'live'),
      ] }] },
      { label: 'Razorpay', fields: [{ name: 'razorpay', type: 'group', admin: { description: 'Configuration and credential checks only. Razorpay cannot take payments in this version.' }, fields: [
        ...presentation(D.razorpay),
        { name: 'mode', label: 'Mode', type: 'select', defaultValue: 'test', options: [{ label: 'Test', value: 'test' }, { label: 'Live', value: 'live' }] },
        credSet('razorpay', 'test'), credSet('razorpay', 'live'),
      ] }] },
      { label: 'Direct UPI QR', fields: [{ name: 'upi', type: 'group', admin: { description: 'Configuration and preview only. A QR is never shown to shoppers and no order is created for this method yet.' }, fields: [
        ...presentation(D.upi),
        { name: 'payeeName', label: 'Payee (merchant) name', type: 'text' },
        { name: 'upiId', label: 'UPI ID', type: 'text', admin: { description: 'For example name@bank.' } },
        { name: 'qrImage', label: 'QR image (optional)', type: 'upload', relationTo: 'media', admin: { description: 'PNG, JPEG or WebP. A screenshot or QR never proves a payment.' } },
        { name: 'instructions', label: 'Instructions for the shopper', type: 'textarea' },
      ] }] },
    ] },
  ],
}
