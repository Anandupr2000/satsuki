import type { CollectionConfig, Field } from 'payload'
import { adminOnly } from '../lib/access'

// Durable, immutable credential revisions. Each order remembers the revision it was started with, so resume,
// expiry and webhooks keep using the right provider/account/mode even after the CMS settings change.
// Rows are written by server code only (local API); nobody can create, edit or delete them through REST/GraphQL.
// Secrets are AES-256-GCM encrypted and are blanked on every read unless server code asks with context.readSecrets.
const secretField = (name: string): Field => ({
  name,
  type: 'text',
  admin: { readOnly: true },
  hooks: {
    afterRead: [({ value, req }) => ((req.context as any)?.readSecrets === true ? value : value ? '' : value)],
    // Revisions are immutable: a secret is written once, when the revision is created. Payload reads the existing row
    // through afterRead (which blanks the secret) and writes that blanked copy back on ANY update (superseding a revision,
    // a connection test, retiring it), silently destroying the encrypted key. On update, put the stored value back from
    // the raw row (adapter read: no hooks) so no update can ever change or erase it.
    beforeChange: [async ({ value, operation, originalDoc, req }) => {
      if (operation !== 'update' || !originalDoc?.id) return value
      const raw: any = await (req.payload.db as any).findOne({ collection: 'payment-credentials', where: { id: { equals: originalDoc.id } }, req })
      return raw && raw[name] !== undefined ? raw[name] : value
    }],
  },
})

export const PaymentCredentials: CollectionConfig = {
  slug: 'payment-credentials',
  labels: { singular: 'Payment credential revision', plural: 'Payment credential revisions' },
  graphQL: false,
  admin: {
    group: 'Payments',
    useAsTitle: 'keyHint',
    defaultColumns: ['provider', 'mode', 'status', 'keyHint', 'accountId', 'createdAt'],
    description: 'History of saved payment credentials. Secrets are never shown. Kept so unfinished payments can still be completed after a change.',
  },
  access: { read: adminOnly, create: () => false, update: () => false, delete: () => false },
  fields: [
    { name: 'provider', type: 'select', required: true, index: true, options: [{ label: 'Stripe', value: 'stripe' }, { label: 'Razorpay', value: 'razorpay' }] },
    { name: 'mode', type: 'select', required: true, index: true, options: [{ label: 'Test', value: 'test' }, { label: 'Live', value: 'live' }] },
    { name: 'status', type: 'select', required: true, defaultValue: 'current', index: true,
      options: [{ label: 'Current', value: 'current' }, { label: 'Superseded (still used by older payments)', value: 'superseded' }, { label: 'Retired', value: 'retired' }] },
    { name: 'source', type: 'select', defaultValue: 'cms', options: [{ label: 'Entered in the CMS', value: 'cms' }, { label: 'Imported from environment', value: 'env_import' }] },
    { name: 'publicKey', type: 'text', admin: { readOnly: true, description: 'Razorpay Key ID (not secret).' } },
    secretField('secretKeyEnc'),
    secretField('webhookSecretEnc'),
    { name: 'keyHint', type: 'text', admin: { readOnly: true, description: 'Last characters of the key, to tell revisions apart.' } },
    { name: 'accountId', type: 'text', admin: { readOnly: true, description: 'Provider account ID learned from a successful connection test. Used to tell key rotation from an account change.' } },
    { name: 'verifiedAt', type: 'date', admin: { readOnly: true } },
    { name: 'lastTestAt', type: 'date', admin: { readOnly: true } },
    { name: 'lastTestOk', type: 'checkbox', admin: { readOnly: true } },
    { name: 'lastTestMessage', type: 'text', admin: { readOnly: true } },
    { name: 'createdByEmail', type: 'text', admin: { readOnly: true } },
    { name: 'supersededAt', type: 'date', admin: { readOnly: true } },
    { name: 'retiredAt', type: 'date', admin: { readOnly: true } },
    { name: 'retiredByEmail', type: 'text', admin: { readOnly: true } },
  ],
}