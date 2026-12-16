import type { CollectionConfig } from 'payload'
import { isAdminUser } from '../lib/access'
import { can } from '../lib/rbac/engine'
import { resendHandler } from '../lib/delivery/endpoints'

// T36: one row per intended email (the "outbox"). Written in the same database transaction as the business change that
// caused it where possible, sent later by the scheduler. No message body is stored: it is built at send time, so setup
// tokens and private links are never kept here. Only the recipient and a small reference to the order are.
export const EmailOutbox: CollectionConfig = {
  slug: 'email-outbox',
  admin: { useAsTitle: 'kind', group: 'Shoppers', defaultColumns: ['createdAt', 'kind', 'to', 'state', 'attempts', 'lastError'], description: 'Emails waiting to go out, and what happened to each. "Accepted" means the mail provider took it, not that it reached the inbox.' },
  access: { read: ({ req }) => can(req.user, 'email.log.read'), create: () => false, update: () => false, delete: ({ req }) => isAdminUser(req.user) },
  timestamps: true,
  endpoints: [{ path: '/:id/resend', method: 'post', handler: resendHandler }],
  fields: [
    { name: 'resend', type: 'ui', admin: { components: { Field: '/components/admin/ResendEmailButton#ResendEmailButton' } } },
    { name: 'idempotencyKey', type: 'text', required: true, unique: true, index: true, admin: { readOnly: true, description: 'One business event for one recipient. A repeat of the same event cannot create a second email.' } },
    { name: 'kind', type: 'text', required: true, index: true, admin: { readOnly: true } },
    { name: 'to', type: 'text', required: true, admin: { readOnly: true } },
    { name: 'ref', type: 'json', admin: { readOnly: true, description: 'Which order and event. No email body, token or link is stored.' } },
    { name: 'state', type: 'select', required: true, defaultValue: 'pending', index: true, admin: { readOnly: true }, options: ['pending', 'processing', 'retry_scheduled', 'on_hold', 'accepted', 'failed', 'exhausted', 'cancelled'] },
    { name: 'attempts', type: 'number', defaultValue: 0, admin: { readOnly: true } },
    { name: 'maxAttempts', type: 'number', defaultValue: 6, admin: { readOnly: true } },
    { name: 'ambiguousCount', type: 'number', defaultValue: 0, admin: { readOnly: true } },
    { name: 'possiblySent', type: 'checkbox', defaultValue: false, admin: { readOnly: true, description: 'An attempt ended without a clear answer, so a copy may already have been delivered.' } },
    { name: 'nextAttemptAt', type: 'date', required: true, index: true, admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'lockToken', type: 'text', admin: { hidden: true } },
    { name: 'lockedUntil', type: 'date', index: true, admin: { readOnly: true } },
    { name: 'lastAttemptAt', type: 'date', admin: { readOnly: true } },
    { name: 'acceptedAt', type: 'date', admin: { readOnly: true } },
    { name: 'lastFailure', type: 'select', options: ['transient', 'permanent', 'ambiguous', 'config'], admin: { readOnly: true } },
    { name: 'heldSince', type: 'date', admin: { readOnly: true, description: 'On hold because email setup is wrong. Sent automatically once fixed; gives up after 7 days.' } },
    { name: 'manualResends', type: 'number', defaultValue: 0, admin: { readOnly: true, description: 'Staff resends (limit 3).' } },
    { name: 'lastResendBy', type: 'text', admin: { readOnly: true } },
    { name: 'lastResendAt', type: 'date', admin: { readOnly: true } },
    { name: 'lastError', type: 'text', admin: { readOnly: true, description: 'Cleaned of keys, tokens and private links.' } },
  ],
}
