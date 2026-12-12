import type { CollectionConfig } from 'payload'
import { staffOnly } from '../lib/access'

// Payment screenshots sent by shoppers. Private: only signed-in staff can open them, and nobody can create, change or
// delete them through the API (the server saves them after checking ownership, size and real image content).
// A screenshot is supporting evidence only. It never marks an order paid.
export const PaymentProofs: CollectionConfig = {
  slug: 'payment-proofs',
  labels: { singular: 'Payment screenshot', plural: 'Payment screenshots' },
  graphQL: false,
  admin: { group: 'Payments', useAsTitle: 'filename', defaultColumns: ['filename', 'orderNumber', 'createdAt'], description: 'Screenshots from shoppers. Supporting evidence only: always check the bank statement.' },
  access: { read: staffOnly, create: () => false, update: () => false, delete: () => false },
  upload: { staticDir: 'payment-proofs', mimeTypes: ['image/png', 'image/jpeg', 'image/webp'], imageSizes: [] },
  fields: [{ name: 'orderNumber', type: 'text', index: true, admin: { readOnly: true } }],
}
