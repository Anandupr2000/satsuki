import type { CollectionConfig, FieldAccess } from 'payload'
import { dropCacheHook } from '../lib/cache'
import { isStaffUser } from '../lib/access'
import { can } from '../lib/rbac/engine'
import { seoFields } from '../fields/seo'
import { previewField, shareField } from '../fields/preview'
import { mirrorStatus } from '../lib/draftSync'

const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
const RESERVED = new Set(['new', 'all', 'admin', 'api'])

/**
 * Storefront collections (e.g. "Collection One"). A product can belong to SEVERAL collections (set on the product).
 * Permissions reuse existing ones, nothing new:
 *   - create / edit / archive a collection .......... catalog.taxonomy.manage  (Super Admin, Store Manager, Content Manager)
 *   - choose which collections show on the home page,
 *     and their order there ........................... content.site.edit       (Super Admin, Store Manager, Content Manager)
 * The public sees only published collections; staff see all. Nothing is ever deleted: archive instead.
 */
const featureAccess: FieldAccess = ({ req }) => can(req.user, 'content.site.edit')

export const ProductCollections: CollectionConfig = {
  slug: 'product-collections',
  labels: { singular: 'Collection', plural: 'Collections' },
  admin: { group: 'Collections', useAsTitle: 'title', defaultColumns: ['title', 'status', 'featuredOnHome', 'homeOrder', 'order'], description: 'Groups of products shown on the shop. A product can be in several collections (choose them on the product).' },
  access: {
    read: ({ req }) => (isStaffUser(req.user) ? true : { status: { equals: 'published' } }),
    create: ({ req }) => can(req.user, 'catalog.taxonomy.manage'),
    update: ({ req }) => can(req.user, 'catalog.taxonomy.manage') || can(req.user, 'content.site.edit'),
    delete: () => false,
  },
  // Save draft / Publish with version history. Shoppers only ever see the published copy.
  versions: { drafts: true, maxPerDoc: 25 },
  hooks: {
    afterChange: [dropCacheHook],
    afterDelete: [dropCacheHook],
    beforeChange: [mirrorStatus({ allowArchived: true })],
    beforeValidate: [
      ({ data }) => {
        if (data && !data.slug && data.title) data.slug = slugify(data.title)
        if (data?.slug) data.slug = slugify(String(data.slug))
        if (data?.slug && RESERVED.has(data.slug)) throw new Error(`"${data.slug}" cannot be used as a collection address. Choose another.`)
        return data
      },
    ],
  },
  fields: [
    previewField('preview', [], undefined, { base: '/collections' }),
    { name: 'title', type: 'text', required: true },
    { name: 'slug', type: 'text', unique: true, index: true, admin: { position: 'sidebar', description: 'Used in the address /collections/<slug>. Made from the title if left empty.' } },
    { name: 'status', type: 'select', enumName: 'enum_product_collections_visibility', defaultValue: 'draft', index: true, options: [{ label: 'Draft (hidden)', value: 'draft' }, { label: 'Published', value: 'published' }, { label: 'Archived (hidden)', value: 'archived' }], admin: { position: 'sidebar', description: 'Draft and Published follow the buttons at the top (Save draft / Publish). Choose Archived to retire a collection; to bring it back choose Draft, then Publish.' } },
    { name: 'intro', label: 'Short description', type: 'textarea', admin: { description: 'Shown under the collection name on its page and in the collections list.' } },
    { name: 'image', label: 'Cover image', type: 'upload', relationTo: 'media', admin: { description: 'Used on the collections list and at the top of the collection page.' } },
    { name: 'order', label: 'Order in lists', type: 'number', defaultValue: 100, admin: { position: 'sidebar', description: 'Lower numbers come first in the collections list.' } },
    {
      type: 'collapsible', label: 'Home page', admin: { initCollapsed: false, description: 'Needs permission to edit website content.' },
      fields: [
        { name: 'featuredOnHome', label: 'Show on the home page', type: 'checkbox', defaultValue: false, access: { create: featureAccess, update: featureAccess } },
        { name: 'homeOrder', label: 'Order on the home page', type: 'number', defaultValue: 100, access: { create: featureAccess, update: featureAccess }, admin: { description: 'Lower numbers come first.' } },
        { name: 'homeLimit', label: 'Products shown on the home page', type: 'number', defaultValue: 4, min: 1, max: 12, access: { create: featureAccess, update: featureAccess } },
      ],
    },
    seoFields('collection'),
    shareField('collection'),
  ],
}
