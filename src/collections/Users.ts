import type { CollectionConfig } from 'payload'
import { adminOnly, isAdminUser, isStaffUser, staffOnly } from '../lib/access'

export const Users: CollectionConfig = {
  slug: 'users',
  admin: { useAsTitle: 'email' },
  auth: true,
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
