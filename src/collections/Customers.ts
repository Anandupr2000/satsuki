import type { CollectionConfig } from 'payload'
import { isCustomerUser, isStaffUser, staffOnly } from '../lib/access'

export const Customers: CollectionConfig = {
  slug: 'customers',
  admin: { useAsTitle: 'email', group: 'Shoppers', defaultColumns: ['email', 'name', 'emailVerified', 'createdAt'] },
  auth: {
    tokenExpiration: 60 * 60 * 24 * 7, // stay signed in for 7 days
    maxLoginAttempts: 5,
    lockTime: 10 * 60 * 1000, // 10 minutes
    verify: false, // we send our own verification email (so it follows the CMS email settings)
  },
  access: {
    admin: () => false, // shoppers can never open /admin
    // Shoppers are created by the storefront (server action), never through the public API.
    create: staffOnly,
    read: ({ req }) => (isStaffUser(req.user) ? true : isCustomerUser(req.user) ? { id: { equals: req.user!.id } } : false),
    // Profile changes go through server actions; the API stays staff-only so nobody can set `emailVerified`.
    update: staffOnly,
    delete: staffOnly,
  },
  fields: [
    { name: 'name', type: 'text' },
    { name: 'phone', type: 'text' },
    { name: 'emailVerified', type: 'checkbox', defaultValue: false, admin: { description: 'True once the shopper has confirmed this email address' } },
  ],
}