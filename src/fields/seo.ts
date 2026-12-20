import type { Field } from 'payload'

/**
 * Search and sharing fields, reused by products, collections and the home page.
 * Meta* is what Google shows; og* is what appears when a link is shared (WhatsApp, Facebook, Instagram, X).
 * Every field is optional: anything left empty falls back (og* -> meta* -> the page's own title / description / photo
 * -> the site-wide SEO settings), so pages work without filling these in.
 */
export const seoFields = (what: string, name = 'seo', label = 'SEO and sharing'): Field => ({
  name,
  label,
  type: 'group',
  admin: { description: `How this ${what} appears in Google and when its link is shared. All optional: empty fields fall back to the ${what}'s own details, then to the site-wide SEO settings.` },
  fields: [
    { name: 'metaTitle', label: 'Meta title', type: 'text', maxLength: 70, admin: { description: 'Shown as the headline in Google results. Aim for 50–60 characters.' } },
    { name: 'metaDescription', label: 'Meta description', type: 'textarea', maxLength: 200, admin: { description: 'Shown under the headline in Google results. Aim for 120–160 characters.' } },
    { name: 'metaImage', label: 'Meta image', type: 'upload', relationTo: 'media', admin: { description: 'Used by search engines when they show a picture for this page.' } },
    { name: 'ogTitle', label: 'Sharing title (Open Graph)', type: 'text', maxLength: 90, admin: { description: 'Headline when the link is shared. Empty = the meta title.' } },
    { name: 'ogDescription', label: 'Sharing description (Open Graph)', type: 'textarea', maxLength: 200, admin: { description: 'Text under the headline when the link is shared. Empty = the meta description.' } },
    { name: 'ogImage', label: 'Sharing image (Open Graph)', type: 'upload', relationTo: 'media', admin: { description: 'Picture shown when the link is shared. Best size 1200×630 px. Empty = the meta image.' } },
  ],
})
