import type { CollectionConfig } from 'payload'
import { dropCacheHook } from '../lib/cache'

export const Media: CollectionConfig = {
  slug: 'media',
  // Logo, icon and sharing images are read through the cached site settings, so a changed picture must drop that cache.
  hooks: { afterChange: [dropCacheHook], afterDelete: [dropCacheHook] },
  access: { read: () => true },
  upload: {
    staticDir: 'media',
    imageSizes: [
      { name: 'thumb', width: 400, height: 520, position: 'centre' },
      { name: 'card', width: 800, height: 1040, position: 'centre' },
    ],
    mimeTypes: ['image/*'],
  },
  fields: [{ name: 'alt', type: 'text', required: true }],
  admin:{
    group: "Collections"
  }
}
