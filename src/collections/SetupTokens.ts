import type { CollectionConfig } from 'payload'
import { adminOnly } from '../lib/access'

// One-time codes that let a shopper choose a password for an account created from an order.
// Only a hash of each code is stored. Rows are written and consumed by server code (lib/setupTokens.ts)
// through the local API; nobody can create, change or delete them through the public API.
export const SetupTokens: CollectionConfig = {
  slug: 'account-setup-tokens',
  labels: { singular: 'Account setup code', plural: 'Account setup codes' },
  admin: {
    group: 'Shoppers',
    useAsTitle: 'purpose',
    defaultColumns: ['purpose', 'customer', 'order', 'expiresAt', 'consumedAt', 'revokedAt'],
    description: 'Hashed one-time codes for setting a password. For checking only: the codes themselves are never stored.',
  },
  access: { read: adminOnly, create: () => false, update: () => false, delete: () => false },
  fields: [
    { name: 'tokenHash', type: 'text', required: true, unique: true, index: true },
    {
      name: 'purpose',
      type: 'select',
      required: true,
      options: [
        { label: 'Email link (24 hours)', value: 'email_setup' },
        { label: 'This browser (30 minutes)', value: 'browser_setup' },
      ],
    },
    { name: 'customer', type: 'relationship', relationTo: 'customers', required: true, index: true },
    { name: 'order', type: 'relationship', relationTo: 'orders', required: true, index: true },
    { name: 'expiresAt', type: 'date', required: true },
    { name: 'consumedAt', type: 'date' },
    { name: 'revokedAt', type: 'date' },
  ],
}
