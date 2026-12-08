import type { CollectionConfig } from 'payload'
import { isCustomerUser, isStaffUser, staffField, staffOnly } from '../lib/access'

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
    {
      name: 'passwordSet',
      label: 'Password chosen',
      type: 'checkbox',
      defaultValue: true,
      access: { read: staffField },
      admin: {
        position: 'sidebar',
        description: 'Off for an account made from an order until the shopper chooses a password. Such an account cannot be logged in to before that. Older accounts count as chosen.',
      },
    },
    {
      name: 'accountOrigin',
      label: 'Account made',
      type: 'select',
      defaultValue: 'self_registered',
      access: { read: staffField },
      options: [
        { label: 'By the shopper (Create account)', value: 'self_registered' },
        { label: 'From an order, with the shopper\u2019s consent', value: 'order_opt_in' },
      ],
      admin: { position: 'sidebar', description: 'How this account came to exist.' },
    },
    { name: 'setupCompletedAt', label: 'Password chosen on', type: 'date', access: { read: staffField }, admin: { position: 'sidebar', readOnly: true } },
  ],
}