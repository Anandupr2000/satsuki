import { can } from './engine'

/**
 * Which permission a staff member needs before a collection or global shows in the admin menu and on the dashboard.
 * Super Admin holds every permission, so they see everything. Anything not listed keeps Payload's own behaviour.
 * This only hides the entry; the data itself is still protected by each collection's access rules.
 */
const SA_ONLY = 'staff.read'
export const NAV_PERMISSION: Readonly<Record<string, string>> = {
  media: 'media.read',
  products: 'catalog.read',
  'product-collections': 'catalog.read',
  orders: 'orders.read',
  subscribers: 'subscribers.manage',
  'restock-requests': 'subscribers.manage',
  'restock-notices': 'subscribers.manage',
  'restock-settings': 'subscribers.manage',
  customers: 'customers.read',
  'account-setup-tokens': 'customers.setup.resend',
  'email-log': 'email.log.read',
  'email-outbox': 'email.log.read',
  'payment-audit': 'payments.read',
  'payment-proofs': 'payments.read',
  'payment-credentials': SA_ONLY,
  users: SA_ONLY,
  'staff-tokens': SA_ONLY,
  'staff-sessions': SA_ONLY,
  'auth-throttle': SA_ONLY,
  'staff-approvals': SA_ONLY,
  'error-events': SA_ONLY,
  'site-settings': 'content.site.edit',
  'home-page': 'content.site.edit',
  'account-settings': 'content.site.edit',
  'email-settings': 'email.transport.manage',
  'payment-settings': SA_ONLY,
  'storage-settings': SA_ONLY,
  'observability-settings': SA_ONLY,
}

/** True when this user should see the entry. Unlisted slugs are visible. */
export const navVisible = (user: unknown, slug: string): boolean => {
  const perm = NAV_PERMISSION[slug]
  return perm ? can(user, perm) : true
}
