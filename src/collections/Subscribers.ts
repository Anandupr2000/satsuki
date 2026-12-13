import type { CollectionConfig } from 'payload'
import { staffOnly } from '../lib/access'

export const Subscribers: CollectionConfig = {
  slug: 'subscribers',
  admin: { useAsTitle: 'email', defaultColumns: ['email', 'createdAt'], group: 'Collections' },
  // Staff only, for every operation. Shoppers (customers) and visitors have no access through the API.
  // Sign-ups still work: the storefront form saves through a server action that uses the local API,
  // which does not go through these rules.
  access: {
    read: staffOnly,
    create: staffOnly,
    update: staffOnly,
    delete: staffOnly,
  },
  fields: [{ name: 'email', type: 'email', required: true, unique: true }],
}