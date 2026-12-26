import type { CollectionConfig } from 'payload'
import { dropCacheHook } from '../lib/cache'

import { isStaffUser, staffOnly } from '../lib/access'
import { seoFields } from '../fields/seo'
import { previewField, shareField } from '../fields/preview'
import { mirrorStatus, reconcileStock } from '../lib/draftSync'

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i
const hasVariants = (data: any) => Array.isArray(data?.variants) && data.variants.length > 0

const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')

export const Products: CollectionConfig = {
  slug: 'products',
  admin: { useAsTitle: 'title', defaultColumns: ['title', 'price', 'stock', 'status'], group: 'Collections'},
  access: {
    create: staffOnly,
    update: staffOnly,
    delete: staffOnly,
    // Public can only read published products; staff see everything.
    read: ({ req }) => (isStaffUser(req.user) ? true : { status: { equals: 'published' } }),
  },
  // Save draft / Publish with version history. Shoppers only ever see the published copy.
  versions: { drafts: true, maxPerDoc: 25 },
  hooks: {
    afterChange: [dropCacheHook],
    afterDelete: [dropCacheHook],
    // Restock requests and drafts cannot exist without their product, so they go with it.
    beforeDelete: [
      async ({ id, req }) => {
        for (const collection of ['restock-requests', 'restock-notices'] as const) {
          await req.payload.delete({ collection, where: { product: { equals: id } }, req })
        }
      },
    ],
    beforeChange: [
      mirrorStatus(),
      async ({ data, originalDoc, operation, req }) => {
        if (operation !== 'update' || !originalDoc?.id || !isStaffUser(req.user) || req.context?.stockHandled) return data
        const live = await (req.payload.db as any).findOne({ collection: 'products', where: { id: { equals: originalDoc.id } }, req })
        return reconcileStock(data, originalDoc, live)
      },
    ],
    beforeValidate: [
      ({ data }) => {
        if (data && !data.slug && data.title) data.slug = slugify(data.title)
        return data
      },
    ],
  },
  fields: [
    previewField('preview', [], undefined, { base: '/product' }),
    { name: 'title', type: 'text', required: true },
    { name: 'slug', type: 'text', unique: true, index: true, admin: { position: 'sidebar' } },
    { name: 'collections', label: 'Collections', type: 'relationship', relationTo: 'product-collections', hasMany: true, index: true, admin: { position: 'sidebar', description: 'A product can be in several collections.' } },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'draft',
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Published', value: 'published' },
      ],
      admin: { position: 'sidebar', readOnly: true, description: 'Set by the buttons at the top: Publish makes the product visible in the shop, Save draft or Unpublish hides it.' },
    },
    { name: 'colour', type: 'text', admin: { description: 'e.g. Dusty Rose' } },
    { name: 'tagline', type: 'text', admin: { description: 'e.g. Floral embroidered suit set' } },
    { name: 'price', type: 'number', required: true, min: 0, admin: { description: 'Price in ₹ (rupees)' } },
    {
      name: 'compareAtPrice',
      type: 'number',
      min: 0,
      admin: { description: 'Optional original price in ₹ to show a strike-through' },
    },
    {
      name: 'stock',
      type: 'number',
      required: true,
      defaultValue: 0,
      min: 0,
      admin: {
        position: 'sidebar',
        description: 'Units available. Hidden once you add colour variants, because each variant keeps its own stock.',
        condition: (data) => !hasVariants(data),
      },
    },
    {
      name: 'images',
      type: 'upload',
      relationTo: 'media',
      hasMany: true,
      admin: { description: 'Main photos. Used as the default for every variant that has no photos of its own.' },
      validate: (value: any, { data }: any) =>
        hasVariants(data) || (Array.isArray(value) && value.length > 0) || 'Add at least one photo.',
    },
    {
      name: 'variants',
      type: 'array',
      labels: { singular: 'Colour variant', plural: 'Colour variants' },
      admin: {
        description:
          'Optional. Add one row per colour. Shoppers see a round swatch for each and can switch between them. Leave empty for a single-colour product.',
        initCollapsed: false,
      },
      fields: [
        { name: 'name', label: 'Colour name', type: 'text', required: true, admin: { description: 'e.g. Dusty Rose' } },
        {
          name: 'hex',
          label: 'Swatch colour',
          type: 'text',
          required: true,
          validate: (v: any) => (typeof v === 'string' && HEX.test(v)) || 'Use a hex colour such as #c9959a',
          admin: {
            description: 'Pick the colour of the round swatch, or type a hex code.',
            placeholder: '#c9959a',
            components: { Field: '/components/admin/ColourField#ColourField' },
          },
        },
        { name: 'stock', type: 'number', required: true, defaultValue: 0, min: 0, admin: { description: 'Units available in this colour' } },
        {
          name: 'images',
          type: 'upload',
          relationTo: 'media',
          hasMany: true,
          admin: { description: 'Photos of this colour. The first one is the card image. Falls back to the main photos if empty.' },
        },
      ],
    },
    { name: 'description', type: 'richText' },
    {
      name: 'details',
      type: 'array',
      labels: { singular: 'Detail', plural: 'Details' },
      admin: { description: 'Fabric, dupatta, bottom, care, etc.' },
      fields: [
        { name: 'label', type: 'text', required: true },
        { name: 'value', type: 'text', required: true },
      ],
    },
    seoFields('product'),
    shareField('product'),
  ],
}