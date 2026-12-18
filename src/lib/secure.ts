import type { CollectionConfig, Field, GlobalConfig } from 'payload'
import { adminOnly, isAdminUser, isCustomerUser, isStaffUser, staffField, staffOnly } from './access'
import { can, canAny } from './rbac/engine'
import { wasPaid } from './inventory'
import { MANUAL_PAID } from './manualConfirmRule'
import { NAV_PERMISSION, navVisible } from './rbac/navAccess'

// Hide menu entries the signed-in staff member has no permission for. A collection that already has its own hidden rule keeps it.
const withNav = <T extends { slug: string; admin?: any }>(c: T): T => {
  if (!NAV_PERMISSION[c.slug]) return c
  const own = c.admin?.hidden
  return { ...c, admin: { ...c.admin, hidden: (args: any) => (typeof own === 'function' ? own(args) : own === true) || !navVisible(args?.user, c.slug) } }
}

const hasField = (fields: Field[] | undefined, name: string) => (fields || []).some((f: any) => f.name === name)

const ORDER_CHANGE_PERMISSIONS = ['orders.process', 'orders.cancel.unpaid', 'orders.cancelRequest.paid', 'payments.confirmManual'] as const

// ---- Orders: customer link, courier, status history, narrow customer read access ----
function extendOrders(orders: CollectionConfig): CollectionConfig {
  const existing = (orders.fields || []) as Field[]
  const hidden = new Set([
    'needsReview', 'reviewNote', 'variantId', 'paymentMethod', 'amountPaid', 'paidAt',
    'stripeSessionId', 'stripePaymentIntentId', 'stockReserved', 'stockReleasedAt', 'expiresAt',
    'statusHistory', 'linkVersion', 'orderReceivedEmailAt',
    'receiptClaimedAt', 'receiptAttempts', 'receiptLastFailure', 'receiptNextAttemptAt',
    'accountOptIn', 'accountOptInAt', 'accountOptInHandledAt',
    'paymentProvider', 'paymentMode', 'paymentRevision', 'upiReference', 'upiReferenceAt', 'upiAttempts', 'upiProof',
  ])
  function protect(fields: Field[]): Field[] {
    return fields.map((field: any) => {
      const f = { ...field }
      if (f.fields) f.fields = protect(f.fields)
      if (f.tabs) f.tabs = f.tabs.map((tab: any) => ({ ...tab, fields: protect(tab.fields) }))
      if (hidden.has(f.name)) f.access = { ...f.access, read: staffField }
      if (f.name === 'paymentResponse') f.access = { ...f.access, read: ({ req }: any) => isAdminUser(req.user) }
      return f
    })
  }
  const patched = protect(existing)

  const extra: Field[] = [
    { name: 'customer', type: 'relationship', relationTo: 'customers', admin: { position: 'sidebar', description: 'Set automatically when the shopper has an account' } },
    {
      name: 'customerType',
      type: 'select',
      defaultValue: 'guest',
      options: [{ label: 'Guest', value: 'guest' }, { label: 'Account', value: 'account' }],
      admin: { position: 'sidebar' },
    },
    {
      name: 'accountOptIn',
      label: 'Asked for an account',
      type: 'checkbox',
      defaultValue: false,
      access: { read: staffField },
      admin: { position: 'sidebar', readOnly: true, description: 'The shopper ticked "create an account for me" at checkout. This is separate from marketing emails.' },
    },
    { name: 'accountOptInAt', type: 'date', access: { read: staffField }, admin: { position: 'sidebar', readOnly: true } },
    { name: 'accountOptInHandledAt', type: 'date', access: { read: staffField }, admin: { position: 'sidebar', readOnly: true, description: 'Set once that request has been dealt with, so it is only ever dealt with once.' } },
    { name: 'courierName', type: 'text', admin: { position: 'sidebar' } },
    { name: 'trackingUrl', type: 'text', admin: { position: 'sidebar', description: 'Optional full link (https://…) to the courier tracking page' } },
    { name: 'dispatchedAt', type: 'date', admin: { position: 'sidebar', date: { pickerAppearance: 'dayAndTime' } } },
    { name: 'linkVersion', type: 'number', defaultValue: 1, access: { read: staffField }, admin: { position: 'sidebar', description: 'Raise by 1 to cancel the order\u2019s private progress link' } },
    { name: 'orderReceivedEmailAt', type: 'date', access: { read: staffField }, admin: { position: 'sidebar', readOnly: true } },
    // R1B. Receipt delivery state. orderReceivedEmailAt keeps its meaning: the mail provider accepted the receipt.
    // These four only coordinate sending and retrying; they hold no addresses, links or codes.
    { name: 'receiptClaimedAt', type: 'date', access: { read: staffField }, admin: { position: 'sidebar', readOnly: true, description: 'A receipt send is in progress (or was interrupted) since this time.' } },
    { name: 'receiptAttempts', type: 'number', defaultValue: 0, access: { read: staffField }, admin: { position: 'sidebar', readOnly: true } },
    { name: 'receiptLastFailure', type: 'text', access: { read: staffField }, admin: { position: 'sidebar', readOnly: true, description: 'Short code for why the last receipt attempt did not finish.' } },
    { name: 'receiptNextAttemptAt', type: 'date', access: { read: staffField }, admin: { position: 'sidebar', readOnly: true, description: 'Earliest time the automatic retry will try this receipt again.' } },
    {
      name: 'statusHistory',
      type: 'array',
      access: { read: staffField },
      admin: { readOnly: true, description: 'Filled in automatically', initCollapsed: true },
      fields: [
        { name: 'status', type: 'text' },
        { name: 'at', type: 'date' },
        { name: 'by', type: 'text' },
      ],
    },
  ].filter((f: any) => !hasField(patched, f.name)) as Field[]

  const historyHook = ({ data, originalDoc, operation, req }: any) => {
    const now = new Date().toISOString()
    const by = req?.user?.email || 'system'
    const current = originalDoc?.statusHistory || []
    data.statusHistory = current
    // Once set, the provider/mode/credential revision of a payment can never be changed (routing safety).
    if (operation === 'update' && originalDoc) {
      for (const k of ['paymentProvider', 'paymentMode', 'paymentRevision']) if (originalDoc[k] != null) data[k] = originalDoc[k]
    }
    if (operation === 'create') {
      data.statusHistory = [...current, { status: data.status || 'awaiting_payment', at: now, by: 'system' }]
    } else if (data.status && originalDoc && data.status !== originalDoc.status) {
      data.statusHistory = [...current, { status: data.status, at: now, by }]
      if (data.status === 'shipped' && !originalDoc.dispatchedAt && !data.dispatchedAt) data.dispatchedAt = now
    }
    return data
  }

  // B06: a staff request can never write payment evidence, create an order as paid, or move a never-paid order to a paid
  // (or refunded) status without payments.confirmManual. Runs first, so the server's own manual-confirmation step
  // (which sets the evidence after a permitted change) is unaffected. Server code without a user is not restricted here.
  const EVIDENCE = ['paidAt', 'amountPaid', 'confirmedVia', 'confirmedBy', 'confirmedAt', 'stockReserved', 'stockReleasedAt', 'expiresAt', 'stripeSessionId', 'stripePaymentIntentId']
  const paymentGuard = ({ data, originalDoc, operation, req }: any) => {
    if (!isStaffUser(req.user) || req.context?.stockHandled || !data) return data
    for (const k of EVIDENCE) delete data[k]
    if (operation === 'create') {
      if (data.status && data.status !== 'awaiting_payment') throw new Error('An order cannot be created as paid or beyond. Payments are confirmed by staff after checking the bank.')
      return data
    }
    if (operation === 'update' && originalDoc && data.status && data.status !== originalDoc.status && !wasPaid(originalDoc)) {
      const toPaid = MANUAL_PAID.includes(data.status)
      if ((toPaid && !can(req.user, 'payments.confirmManual')) || data.status === 'refunded') throw new Error('This order has not been paid. Only staff allowed to confirm payments can mark it paid, and a never-paid order cannot be refunded.')
    }
    return data
  }

  return {
    ...orders,
    access: {
      ...orders.access,
      // T35: staff need orders.read to see orders and a processing / payment permission to change them (RBAC permissions,
      // not merely "is staff"). Creating and deleting keep their earlier rules until B06.
      read: ({ req }) =>
        can(req.user, 'orders.read') ? true : isCustomerUser(req.user) ? { customer: { equals: req.user!.id } } : false,
      create: staffOnly,
      update: ({ req }) => canAny(req.user, ORDER_CHANGE_PERMISSIONS),
      delete: adminOnly,
    },
    hooks: {
      ...orders.hooks,
      beforeChange: [paymentGuard, ...(orders.hooks?.beforeChange || []), historyHook],
      afterRead: [
        ...(orders.hooks?.afterRead || []),
        ({ doc, req, overrideAccess }) => {
          // Payload can recreate a denied array as [] after field access runs.
          if (!overrideAccess && !isStaffUser(req.user)) delete doc.statusHistory
          return doc
        },
      ],
    },
    fields: [...patched, ...extra],
  }
}

/**
 * Applies explicit staff-only access rules to every collection by slug, without editing those files.
 * Anything not listed keeps its own rules.
 */
export function secureCollections(cols: CollectionConfig[]): CollectionConfig[] {
  return cols.map(withNav).map((c) => {
    switch (c.slug) {
      case 'media':
        return { ...c, access: { ...c.access, read: () => true, create: staffOnly, update: staffOnly, delete: staffOnly } }
      case 'orders':
        return extendOrders(c)
      case 'subscribers':
        // Sign-ups go through a server action (local API), so the public REST API stays closed.
        return { ...c, access: { ...c.access, read: staffOnly, create: staffOnly, update: staffOnly, delete: staffOnly } }
      default:
        return c
    }
  })
}

export function secureGlobals(globals: GlobalConfig[]): GlobalConfig[] {
  return globals.map(withNav).map((g) => {
    if (g.slug === 'site-settings' || g.slug === 'home-page') {
      return { ...g, access: { ...g.access, read: () => true, update: staffOnly } }
    }
    return g
  })
}