import type { CollectionConfig } from 'payload'
import { adminOnly } from '../lib/access'

// B08. The shared approval foundation: one row per request, written only by server code (src/lib/rbac/staffApprovals.ts).
// Only `staff_email_change` is operational; other workflows will add their own `workflow` value and permissions later.
export const StaffApprovals: CollectionConfig = {
  slug: 'staff-approvals',
  labels: { singular: 'Approval request', plural: 'Approval requests' },
  admin: { group: 'Administration', useAsTitle: 'workflow', defaultColumns: ['workflow', 'status', 'requester', 'reviewer', 'expiresAt'], description: 'Requests that need another Super Administrator. Use My Approvals to review them.' },
  access: { read: adminOnly, create: () => false, update: () => false, delete: () => false },
  fields: [
    { name: 'workflow', type: 'select', required: true, index: true, options: [{ label: 'Staff email change', value: 'staff_email_change' }] },
    { name: 'status', type: 'select', required: true, index: true, defaultValue: 'pending', options: ['pending', 'approved', 'rejected', 'cancelled', 'expired', 'completed', 'failed'] },
    { name: 'subject', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'requester', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'reviewer', type: 'relationship', relationTo: 'users' },
    { name: 'oldEmail', type: 'text' },
    { name: 'newEmail', type: 'text' },
    { name: 'reason', type: 'text' },
    { name: 'reviewNote', type: 'text' },
    { name: 'expiresAt', type: 'date', required: true, admin: { description: 'The request must be reviewed before this time.' } },
    { name: 'reviewedAt', type: 'date' },
    { name: 'verifyExpiresAt', type: 'date', admin: { description: 'After approval the new address must be verified before this time (24 hours).' } },
    { name: 'completedAt', type: 'date' },
  ],
}
