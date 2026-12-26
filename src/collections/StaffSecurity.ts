import type { CollectionConfig } from 'payload'
import { adminOnly } from '../lib/access'

// Server-only stores behind staff sign-in security (B03). Written and read by trusted server code through the Local API;
// nobody can create, change or delete rows through the REST API, and only Super Admins can read them.
const serverOnly = { read: adminOnly, create: () => false, update: () => false, delete: () => false }

export const StaffTokens: CollectionConfig = {
  slug: 'staff-tokens',
  labels: { singular: 'Staff link code', plural: 'Staff link codes' },
  admin: { group: 'Administration', useAsTitle: 'purpose', defaultColumns: ['purpose', 'user', 'expiresAt', 'consumedAt', 'revokedAt'], description: 'Hashed one-time codes for staff invitations and password resets. The codes themselves are never stored.' },
  access: serverOnly,
  fields: [
    { name: 'tokenHash', type: 'text', required: true, unique: true, index: true },
    { name: 'purpose', type: 'select', required: true, options: [{ label: 'Invitation (24 hours)', value: 'staff_invite' }, { label: 'Password reset (30 minutes)', value: 'staff_reset' }, { label: 'New email verification (24 hours)', value: 'staff_email_verify' }] },
    { name: 'user', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'expiresAt', type: 'date', required: true },
    { name: 'consumedAt', type: 'date' },
    { name: 'revokedAt', type: 'date' },
  ],
}

export const StaffSessions: CollectionConfig = {
  slug: 'staff-sessions',
  labels: { singular: 'Staff session', plural: 'Staff sessions' },
  admin: { group: 'Administration', useAsTitle: 'sid', defaultColumns: ['user', 'createdAt', 'lastActivityAt', 'revokedAt'], description: 'Tracks staff activity so idle sessions end after 60 minutes (12 hours at most).' },
  access: serverOnly,
  fields: [
    { name: 'sid', type: 'text', required: true, unique: true, index: true },
    { name: 'user', type: 'relationship', relationTo: 'users', required: true, index: true },
    { name: 'lastActivityAt', type: 'date', required: true },
    { name: 'revokedAt', type: 'date' },
    { name: 'permissionVersion', type: 'number' },
    { name: 'roleConfigVersion', type: 'number' },
  ],
}

export const AuthThrottle: CollectionConfig = {
  slug: 'auth-throttle',
  labels: { singular: 'Sign-in limit', plural: 'Sign-in limits' },
  admin: { group: 'Administration', useAsTitle: 'kind', defaultColumns: ['kind', 'count', 'cooldownUntil', 'lastAttemptAt'], description: 'Counters for failed staff sign-ins by account and by network address. Keys are hashed.' },
  access: serverOnly,
  fields: [
    { name: 'key', type: 'text', required: true, unique: true, index: true },
    { name: 'kind', type: 'select', required: true, options: ['account', 'ip', 'reset-email', 'reset-ip', 'cust-forgot-email', 'cust-forgot-ip', 'cust-register-ip', 'cust-setup-ip', 'cust-restock-ip', 'cust-restock-email', 'client-error-ip'].map((v) => ({ label: v, value: v })) },
    { name: 'count', type: 'number', required: true, defaultValue: 0 },
    { name: 'windowStart', type: 'date' },
    { name: 'cooldownUntil', type: 'date' },
    { name: 'lastAttemptAt', type: 'date' },
  ],
}
