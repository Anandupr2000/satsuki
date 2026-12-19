import type { CollectionConfig } from 'payload'
import { can } from '../lib/rbac/engine'
import { recordAudit } from '../lib/rbac/audit'
import { networkOf } from '../lib/rbac/audit-store/export'
import { PRIVATE_FILES } from '../lib/rbac/files'
import { captureError } from '../lib/obs/capture'

const lastOpen = new Map<string, number>()

// Payment screenshots sent by shoppers. Private: only signed-in staff can open them, and nobody can create, change or
// delete them through the API (the server saves them after checking ownership, size and real image content).
// A screenshot is supporting evidence only. It never marks an order paid.
export const PaymentProofs: CollectionConfig = {
  slug: 'payment-proofs',
  labels: { singular: 'Payment screenshot', plural: 'Payment screenshots' },
  graphQL: false,
  admin: { group: 'Payments', useAsTitle: 'filename', defaultColumns: ['filename', 'orderNumber', 'createdAt'], description: 'Screenshots from shoppers. Supporting evidence only: always check the bank statement.' },
  access: { read: ({ req }) => can(req.user, PRIVATE_FILES['payment-proofs'].permission), create: () => false, update: () => false, delete: () => false },
  upload: {
    staticDir: 'payment-proofs',
    // Payload's own file URL: staff holding payments.read only, and each person's opens are audited (at most once a minute).
    handlers: [async (req: any) => {
      const user = req.user
      if (!can(user, 'payments.read')) return new Response(null, { status: 403 })
      const key = String(user.id), now = Date.now()
      if (now - (lastOpen.get(key) ?? 0) > 60_000) {
        try { await recordAudit(user, { category: 'security', action: 'security.access.restricted', resource: { type: 'restricted-record' }, after: { area: 'payment-screenshot', recordType: 'payment-proofs' }, network: networkOf(req.headers) }); lastOpen.set(key, now) }
        catch (error) { captureError({ category: 'upi', severity: 'error', module: 'payment-proofs', operation: 'access-audit', error }); return new Response(null, { status: 503 }) }
      }
      return undefined as any
    }], mimeTypes: ['image/png', 'image/jpeg', 'image/webp'], imageSizes: [] },
  fields: [{ name: 'orderNumber', type: 'text', index: true, admin: { readOnly: true } }],
}
