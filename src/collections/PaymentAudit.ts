import type { CollectionConfig } from 'payload'
import { adminOnly } from '../lib/access'

// Who changed which payment setting and when. Never contains credentials. Written by server code only.
export const PaymentAudit: CollectionConfig = {
  slug: 'payment-audit',
  labels: { singular: 'Payment audit entry', plural: 'Payment audit log' },
  graphQL: false,
  admin: { group: 'Payments', useAsTitle: 'summary', defaultColumns: ['summary', 'action', 'actor', 'createdAt'], description: 'Change log for payment settings. No secrets are recorded.' },
  access: { read: adminOnly, create: () => false, update: () => false, delete: () => false },
  fields: [
    { name: 'action', type: 'text', required: true, index: true },
    { name: 'actor', type: 'text' },
    { name: 'summary', type: 'text', required: true },
    { name: 'details', type: 'json' },
  ],
}
