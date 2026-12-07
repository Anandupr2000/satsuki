import type { CollectionConfig } from 'payload'
import { adminOnly } from '../lib/access'

export const EmailLog: CollectionConfig = {
  slug: 'email-log',
  admin: { useAsTitle: 'to', group: 'Shoppers', defaultColumns: ['createdAt', 'kind', 'to', 'status'] },
  access: { read: adminOnly, create: () => false, update: () => false, delete: adminOnly },
  fields: [
    { name: 'to', type: 'text' },
    { name: 'kind', type: 'text' },
    { name: 'provider', type: 'text' },
    { name: 'status', type: 'select', options: ['sent', 'failed'] },
    { name: 'error', type: 'text' },
  ],
}