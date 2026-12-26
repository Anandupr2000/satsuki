import type { CollectionConfig, GlobalConfig, PayloadHandler } from 'payload'
import { can } from '../lib/rbac/engine'
import { staffIdentity } from '../lib/rbac/identity'
import { RESTOCK_PERMISSION, RestockError, sendNotice, waitingCount } from '../lib/restock'

// "Tell me when it is back". Shoppers only ever reach these through the storefront server action (local API).
const manage = ({ req }: any) => can(req.user, RESTOCK_PERMISSION)
const never = () => false
const fixed = { create: never, update: never }

export const RestockRequests: CollectionConfig = {
  slug: 'restock-requests',
  labels: { singular: 'Restock request', plural: 'Restock requests' },
  admin: { group: 'Shoppers', useAsTitle: 'email', defaultColumns: ['email', 'product', 'variantName', 'state', 'createdAt'], description: 'Shoppers waiting for a sold-out piece. Delete a row if someone asks to be removed.' },
  access: { read: manage, create: never, update: never, delete: manage },
  fields: [
    { name: 'email', type: 'email', required: true },
    { name: 'product', type: 'relationship', relationTo: 'products', required: true },
    { name: 'variantId', type: 'text', required: true, admin: { hidden: true } },
    { name: 'variantName', label: 'Colour', type: 'text' },
    { name: 'key', type: 'text', required: true, unique: true, index: true, admin: { hidden: true } },
    { name: 'state', type: 'select', required: true, defaultValue: 'waiting', index: true, options: ['waiting', 'queued'], admin: { description: '"queued" means the email was handed to the email outbox.' } },
  ],
}

const H = { 'Cache-Control': 'no-store' }
const sendHandler: PayloadHandler = async (req) => {
  const who = staffIdentity(req.user)
  if (!who) return Response.json({ ok: false, code: 'STAFF_ONLY' }, { status: 401, headers: H })
  if (!can(req.user, RESTOCK_PERMISSION)) return Response.json({ ok: false, code: 'FORBIDDEN' }, { status: 403, headers: H })
  const id = String(req.routeParams?.id ?? '')
  if (!/^[0-9]{1,15}$/.test(id)) return Response.json({ ok: false, code: 'INVALID_ID' }, { status: 400, headers: H })
  try {
    const sent = await sendNotice(req.payload, id, String((req.user as any)?.email || who.id))
    return Response.json({ ok: true, sent }, { headers: H })
  } catch (e) {
    if (e instanceof RestockError) return Response.json({ ok: false, code: e.code }, { status: e.status, headers: H })
    throw e
  }
}

export const RestockNotices: CollectionConfig = {
  slug: 'restock-notices',
  labels: { singular: 'Back-in-stock email', plural: 'Back-in-stock emails' },
  admin: { group: 'Shoppers', useAsTitle: 'productTitle', defaultColumns: ['productTitle', 'variantName', 'state', 'waiting', 'sendAfter', 'sentAt'], description: 'A draft appears here when a piece that shoppers asked about is back in stock. Check it, then send it.', components: { beforeListTable: ['/components/admin/RestockSettingsPanel#RestockSettingsPanel'] } },
  access: { read: manage, create: never, update: manage, delete: never },
  endpoints: [{ path: '/:id/send', method: 'post', handler: sendHandler }],
  fields: [
    { name: 'send', type: 'ui', admin: { components: { Field: '/components/admin/RestockSendButton#RestockSendButton' } } },
    { name: 'productTitle', label: 'Product', type: 'text', access: fixed, admin: { readOnly: true } },
    { name: 'variantName', label: 'Colour', type: 'text', access: fixed, admin: { readOnly: true } },
    { name: 'waiting', label: 'Shoppers waiting', type: 'number', virtual: true, access: fixed, admin: { readOnly: true }, hooks: { afterRead: [({ data, req }) => (data?.state === 'draft' ? waitingCount(req.payload, data) : data?.sentCount)] } },
    { name: 'subject', type: 'text', required: true },
    { name: 'message', type: 'textarea', required: true, admin: { rows: 12, description: '{productLink} becomes the link to the product and must stay in the message. {item} is the product name.' }, validate: (v: unknown) => (typeof v === 'string' && v.includes('{productLink}')) || 'Keep {productLink} in the message.' },
    { name: 'hold', label: 'Do not send this one automatically', type: 'checkbox', defaultValue: false },
    { name: 'state', type: 'select', required: true, defaultValue: 'draft', index: true, options: ['draft', 'sent'], access: fixed, admin: { readOnly: true } },
    { name: 'sendAfter', label: 'Automatic send after', type: 'date', access: fixed, admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'notifiedAt', label: 'Staff notified', type: 'date', access: fixed, admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'sentAt', type: 'date', access: fixed, admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'sentBy', type: 'text', access: fixed, admin: { readOnly: true } },
    { name: 'sentCount', label: 'Emails queued', type: 'number', defaultValue: 0, access: fixed, admin: { readOnly: true } },
    { name: 'product', type: 'relationship', relationTo: 'products', required: true, access: fixed, admin: { readOnly: true } },
    { name: 'variantId', type: 'text', required: true, access: fixed, admin: { hidden: true } },
    // One open draft per product and colour; changes once sent so a later restock can open a new one.
    { name: 'openKey', type: 'text', required: true, unique: true, index: true, access: fixed, admin: { hidden: true } },
  ],
}

export const RestockSettings: GlobalConfig = {
  slug: 'restock-settings',
  label: 'Back-in-stock settings',
  // Edited on the Back-in-stock emails screen (RestockSettingsPanel), so it has no menu entry of its own.
  admin: { group: 'Shoppers', hidden: true },
  access: { read: manage, update: manage },
  fields: [
    { name: 'automatic', label: 'Send back-in-stock emails automatically', type: 'checkbox', defaultValue: false, admin: { description: 'Off: staff press Send on each draft. On: each draft is sent by itself, after staff have been notified and the wait below has passed.' } },
    { name: 'delayMinutes', label: 'Wait after notifying staff (minutes)', type: 'number', defaultValue: 30, min: 5, max: 1440, required: true },
  ],
}
