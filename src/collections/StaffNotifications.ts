import type { CollectionConfig } from 'payload'
import { listHandler, markAllHandler, readHandler } from '../lib/notify/endpoints'
import { NotifyError, viewer } from '../lib/notify/core'

// T38. One shared row per event; who has read it lives in `staff-notification-reads` (one row per staff member).
// Staff only, and only the types their existing RBAC permissions allow. Rows are created by code, never through the API.
export const StaffNotifications: CollectionConfig = {
  slug: 'staff-notifications',
  admin: {
    group: 'Orders', useAsTitle: 'type', defaultColumns: ['lastEventAt', 'type', 'count', 'orderNumber'],
    description: 'Things that need staff attention. Marking one read only affects you.',
    components: { views: { list: { Component: '/components/admin/NotificationCentre#NotificationCentre' } } },
  },
  access: {
    read: ({ req }) => { try { return { type: { in: viewer(req.user).types } } } catch (e) { if (e instanceof NotifyError) return false; throw e } },
    create: () => false, update: () => false, delete: () => false,
  },
  endpoints: [
    { path: '/mine', method: 'get', handler: listHandler },
    { path: '/read-all', method: 'post', handler: markAllHandler },
    { path: '/:id/read', method: 'post', handler: readHandler(true) },
    { path: '/:id/unread', method: 'post', handler: readHandler(false) },
  ],
  fields: [
    { name: 'type', type: 'select', required: true, index: true, options: ['upi_reference_submitted', 'upi_proof_uploaded', 'order_needs_review', 'email_delivery_failed', 'approval_requested', 'system_error', 'restock'], admin: { readOnly: true } },
    { name: 'dedupeKey', type: 'text', required: true, unique: true, index: true, admin: { readOnly: true, description: 'Stops the same event creating a second notification.' } },
    { name: 'orderId', type: 'number', admin: { readOnly: true } },
    { name: 'orderNumber', type: 'text', admin: { readOnly: true } },
    { name: 'count', type: 'number', defaultValue: 1, admin: { readOnly: true, description: 'How many events this row stands for (events of a grouped type inside the window are merged).' } },
    { name: 'groupKey', type: 'text', index: true, admin: { readOnly: true } },
    { name: 'closed', type: 'checkbox', defaultValue: false, admin: { readOnly: true, description: 'Set when someone marks it read. The next event then starts a fresh row.' } },
    { name: 'lastEventAt', type: 'date', index: true, admin: { readOnly: true } },
    { name: 'seen', type: 'json', admin: { hidden: true, description: 'Keys of recent events already counted, so a replay is not counted twice.' } },
    { name: 'meta', type: 'json', admin: { readOnly: true, description: 'Tiny safe tags only. Never payment details, tokens or links.' } },
  ],
}

export const StaffNotificationReads: CollectionConfig = {
  slug: 'staff-notification-reads',
  admin: { hidden: true },
  access: { read: () => false, create: () => false, update: () => false, delete: () => false },
  fields: [
    { name: 'key', type: 'text', required: true, unique: true, index: true },
    { name: 'userId', type: 'text', required: true, index: true },
    { name: 'notificationId', type: 'text', required: true, index: true },
    { name: 'readAt', type: 'date', required: true, index: true },
  ],
}
