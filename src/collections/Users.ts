import type { CollectionConfig } from 'payload'
import { adminOnly, isAdminUser, isStaffUser, staffOnly } from '../lib/access'

export const Users: CollectionConfig = {
  slug: 'users',
  admin: { useAsTitle: 'email' },
  auth: {
    // Set to 0 to disable lockouts completely (recommended for dev only)
    maxLoginAttempts: process.env.NODE_ENV === 'development' ? 0 : 5,
    // Or keep lockTime short during development (in milliseconds)
    lockTime: process.env.NODE_ENV === 'development' ? 10 * 1000 : 600 * 1000,
  },
  access: {
    read: staffOnly,
    create: adminOnly,
    update: ({ req, id }) => isAdminUser(req.user) || (isStaffUser(req.user) && String(req.user!.id) === String(id)),
    delete: adminOnly,
  },
  fields: [
    { name: 'name', type: 'text' },
    {
      name: 'role', type: 'select', required: true, defaultValue: 'admin',
      options: [{ label: 'Admin', value: 'admin' }, { label: 'Finance', value: 'finance' }],
      access: { update: ({ req }) => isAdminUser(req.user) },
      admin: { position: 'sidebar', description: 'Only administrators can change roles.' },
    },
  ],
}
