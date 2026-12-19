import type { CollectionConfig } from 'payload'
import { isAdmin, isAdminUser, isStaff, isStaffUser, staffField } from '../lib/access'
import { restoreOrderStock, withStockLock } from '../lib/inventory'
import { MANUAL_PAID, PAID_STATES, manualConfirmation } from '../lib/orderFlow'
import { wasPaid } from '../lib/inventory'
import { recordOrderEvents } from '../lib/orderNotify'
import { captureError } from '../lib/obs/capture'

// Moving an order into one of these puts its reserved stock back on the shelf, but only while the
// payment was never confirmed. A paid order (gateway success or verified UPI) is never restocked
// automatically (owner rule, Part K of the progress log).
const RELEASE = ['cancelled', 'expired', 'payment_failed']

export const Orders: CollectionConfig = {
  slug: 'orders',
  admin: {
    useAsTitle: 'orderNumber',
    defaultColumns: ['orderNumber', 'customerEmail', 'total', 'status', 'needsReview', 'createdAt'],
    group: 'Collections'
  },
  // Orders are created and updated by the server and managed by staff only.
  access: {
    read: isStaff,
    create: isStaff,
    update: isStaff,
    delete: isAdmin,
  },
  hooks: {
    // A person cancelling an order in the admin gives the stock back. Server code that already
    // handles stock passes context.stockHandled, so nothing is released twice.
    beforeChange: [
      ({ data, originalDoc, operation, req }) => {
        if (
          operation === 'update' &&
          !req.context?.stockHandled &&
          originalDoc?.stockReserved &&
          !wasPaid(originalDoc) && // ever paid (status, paid time or history), not just paid right now
          RELEASE.includes(data?.status)
        ) {
          data.stockReserved = false
          data.stockReleasedAt = new Date().toISOString()
        }
        return data
      },
      // A staff member setting a never-paid order to Paid (or later) by hand. Runs the same steps as the
      // automatic confirmation. Server code that already handles this passes context.stockHandled.
      async ({ data, originalDoc, operation, req }) => {
        if (
          operation === 'update' &&
          !req.context?.stockHandled &&
          isStaffUser(req.user) &&
          originalDoc &&
          MANUAL_PAID.includes(data?.status) &&
          !wasPaid(originalDoc)
        ) {
          Object.assign(data, await manualConfirmation(req.payload, originalDoc, req))
        }
        return data
      },
    ],
    afterChange: [
      // A UPI QR order confirmed by staff: send the usual receipt once (the durable "sent" marker prevents repeats).
      async ({ doc, previousDoc, req }) => {
        if (doc?.paymentMethod === 'upi_qr' && !wasPaid(previousDoc || {}) && wasPaid(doc) && doc.confirmedVia === 'manual') {
          // Loaded on demand: lib/order reaches the Payload client, which imports this config.
          // This hook runs BEFORE the surrounding transaction commits. On PostgreSQL (read committed) the receipt code reads
          // through another connection and can still see the order as unpaid ('not_paid'), so retry briefly until the
          // commit is visible. SQLite happened to hide this. The periodic receipt sweep remains the safety net.
          import('../lib/order')
            .then(async (m) => {
              for (const wait of [0, 150, 300, 600, 1200, 2500]) {
                if (wait) await new Promise((r) => setTimeout(r, wait))
                if ((await m.afterOrderCreated(req.payload, doc)) !== 'not_paid') return
              }
            })
            .catch((e: unknown) => { console.error('UPI receipt failed', e instanceof Error ? e.message : e); captureError({ category: 'upi', severity: 'error', module: 'orders', operation: 'upi-receipt', error: e }) })
        }
        return doc
      },
      async ({ doc, previousDoc, req }) => {
        if (req.context?.stockHandled) return doc
        if (previousDoc?.stockReserved && !doc.stockReserved) {
          await withStockLock(() => restoreOrderStock(req.payload, doc, req))
        }
        return doc
      },
      // T37/T38: record customer-email and staff-notification events for real status/flag changes (record only; see lib/orderNotify.ts).
      recordOrderEvents,
    ],
  },
  fields: [
    { name: 'orderNumber', type: 'text', required: true, unique: true },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'awaiting_payment',
      options: [
        { label: 'Awaiting payment', value: 'awaiting_payment' },
        { label: 'Paid', value: 'paid' },
        { label: 'Packed', value: 'packed' },
        { label: 'Shipped', value: 'shipped' },
        { label: 'Delivered', value: 'delivered' },
        { label: 'Cancelled', value: 'cancelled' },
        { label: 'Expired (not paid in time)', value: 'expired' },
        { label: 'Payment failed', value: 'payment_failed' },
        { label: 'Refunded', value: 'refunded' },
      ],
      admin: {
        position: 'sidebar',
        description:
          'Choosing Paid (or a later step) on an order that was never paid confirms the payment by hand: stock is held again if needed and "Confirmed by" is recorded under Payment.',
        // Asks for confirmation before a payment is confirmed by hand (T15d).
        components: { afterInput: ['/components/admin/ConfirmPaidDialog#ConfirmPaidDialog'] },
      },
    },
    {
      name: 'needsReview', access: { read: staffField },
      label: 'Needs a look',
      type: 'checkbox',
      defaultValue: false,
      admin: { position: 'sidebar', description: 'Set automatically when something about the payment or stock looks wrong.' },
    },
    { name: 'reviewNote', access: { read: staffField }, type: 'textarea', admin: { position: 'sidebar', description: 'Why the order was flagged.' } },
    { name: 'customerName', type: 'text' },
    { name: 'customerEmail', type: 'email' },
    { name: 'customerPhone', type: 'text' },
    {
      name: 'items',
      type: 'array',
      required: true,
      fields: [
        { name: 'product', type: 'relationship', relationTo: 'products' },
        { name: 'title', type: 'text', required: true },
        { name: 'variant', label: 'Colour', type: 'text' },
        { name: 'variantId', access: { read: staffField }, type: 'text', admin: { readOnly: true, description: 'Internal id of the colour; used to put stock back.' } },
        { name: 'price', type: 'number', required: true },
        { name: 'quantity', type: 'number', required: true },
      ],
    },
    { name: 'total', type: 'number', required: true, admin: { description: 'Total in ₹' } },
    {
      name: 'shippingAddress',
      type: 'group',
      fields: [
        { name: 'line1', type: 'text' },
        { name: 'line2', type: 'text' },
        { name: 'city', type: 'text' },
        { name: 'state', type: 'text' },
        { name: 'postalCode', type: 'text' },
        { name: 'country', type: 'text' },
      ],
    },
    { name: 'trackingNumber', type: 'text', admin: { position: 'sidebar' } },
    {
      type: 'collapsible',
      label: 'Payment',
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'paymentMethod', access: { read: staffField },
          type: 'select',
          defaultValue: 'stripe',
          options: [
            { label: 'Stripe', value: 'stripe' },
            { label: 'Razorpay', value: 'razorpay' },
            { label: 'UPI QR', value: 'upi_qr' },
          ],
        },
        {
          name: 'paymentProvider', access: { read: staffField }, type: 'select',
          options: [{ label: 'Stripe', value: 'stripe' }, { label: 'Razorpay', value: 'razorpay' }, { label: 'UPI QR', value: 'upi_qr' }],
          admin: { readOnly: true, description: 'Fixed when the payment started. Used to route this order to the right provider account.' },
        },
        {
          name: 'paymentMode', access: { read: staffField }, type: 'select',
          options: [{ label: 'Test', value: 'test' }, { label: 'Live', value: 'live' }],
          admin: { readOnly: true, description: 'Fixed when the payment started (test or live).' },
        },
        { name: 'paymentRevision', access: { read: staffField }, type: 'number', admin: { readOnly: true, description: 'Credential revision this payment started with (not a secret). Empty on orders from before payment settings moved to the CMS.' } },
        { name: 'upiReference', label: 'UPI reference (UTR) from the shopper', access: { read: staffField }, type: 'text', index: true,
          admin: { readOnly: true, description: 'Typed by the shopper after paying by UPI QR. Check it against your bank statement (amount and reference) before marking the order Paid. A reference alone is not proof.' } },
        { name: 'upiProof', label: 'Payment screenshot (from the shopper)', access: { read: staffField }, type: 'upload', relationTo: 'payment-proofs', admin: { readOnly: true, description: 'Supporting evidence only. Always check the bank statement.' } },
        { name: 'upiReferenceAt', access: { read: staffField }, type: 'date', admin: { readOnly: true } },
        { name: 'upiAttempts', access: { read: staffField }, type: 'number', defaultValue: 0, admin: { readOnly: true, description: 'How many times the shopper submitted a reference (limited).' } },
        { name: 'amountPaid', access: { read: staffField }, type: 'number', admin: { readOnly: true, description: 'Amount received, in ₹' } },
        { name: 'paidAt', access: { read: staffField }, type: 'date', admin: { readOnly: true } },
        { name: 'stripeSessionId', access: { read: staffField }, type: 'text', unique: true, index: true, admin: { readOnly: true } },
        { name: 'stripePaymentIntentId', access: { read: staffField }, type: 'text', admin: { readOnly: true } },
        {
          name: 'confirmedVia',
          label: 'Payment confirmed',
          type: 'select',
          access: { read: staffField },
          options: [
            { label: 'Automatically (payment provider)', value: 'automatic' },
            { label: 'By hand (staff)', value: 'manual' },
          ],
          admin: { readOnly: true, description: 'How the payment was confirmed. Staff only, never shown to the shopper.' },
        },
        {
          name: 'confirmedBy',
          label: 'Confirmed by',
          type: 'relationship',
          relationTo: 'users',
          access: { read: staffField },
          admin: { readOnly: true, description: 'The staff member who confirmed it by hand.' },
        },
        { name: 'confirmedAt', label: 'Confirmed at', type: 'date', access: { read: staffField }, admin: { readOnly: true } },
        {
          name: 'paymentResponse',
          type: 'json',
          admin: { readOnly: true, description: 'What the payment provider sent back. Admins only.' },
          access: { read: ({ req }) => isAdminUser(req.user) },
        },
      ],
    },
    {
      type: 'collapsible',
      label: 'Stock hold',
      admin: { initCollapsed: true },
      fields: [
        { name: 'stockReserved', access: { read: staffField }, type: 'checkbox', defaultValue: false, admin: { readOnly: true, description: 'True while this order is holding units of stock.' } },
        { name: 'stockReleasedAt', access: { read: staffField }, type: 'date', admin: { readOnly: true } },
        { name: 'expiresAt', access: { read: staffField }, type: 'date', admin: { readOnly: true, description: 'When an unpaid order gives its stock back.' } },
        {
          name: 'startedByCustomer',
          label: 'Checkout started by',
          type: 'relationship',
          relationTo: 'customers',
          access: { read: staffField },
          admin: {
            readOnly: true,
            description:
              'The logged-in shopper who began this payment. Used only to remind them to finish it. It does not give them access to the order; that comes from the Customer link, which is set only once the payment is confirmed.',
          },
        },
      ],
    },
  ],
}