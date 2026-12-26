import type { GlobalConfig, Field } from 'payload'
import { dropCacheHook } from '../lib/cache'
import { seoFields } from '../fields/seo'
import { previewField, shareField } from '../fields/preview'

const t = (name: string, label: string, def: string, description?: string): Field => ({
  name,
  label,
  type: 'text',
  defaultValue: def,
  admin: description ? { description } : undefined,
})

export const HomePage: GlobalConfig = {
  slug: 'home-page',
  hooks: { afterChange: [dropCacheHook] },
  label: 'Home page',
  admin: { group: 'Content', description: 'Everything on the home page.' },
  access: { read: () => true },
  versions: { drafts: true, max: 25 },
  fields: [
    previewField('preview', [{ label: 'home page', href: '/' }]),
    {
      type: 'tabs',
      tabs: [
        {
          name: 'hero',
          label: 'Hero',
          fields: [
            {
              name: 'image',
              type: 'upload',
              relationTo: 'media',
              admin: { description: 'Use a large, sharp photo (at least 1800px wide). Leave empty to use the Soft Peach / first product photo.' },
            },
            t('eyebrow', 'Small line above the heading', '', 'Optional. Leave empty to hide.'),
            t('heading', 'Heading', 'Collection One'),
            { name: 'subheading', type: 'textarea', defaultValue: 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.' },
            t('buttonLabel', 'Button label', 'Explore', 'Leave empty to hide the button.'),
            t('buttonUrl', 'Button link', '/shop'),
          ],
        },
        {
          name: 'products',
          label: 'Products section',
          admin: { description: 'The main product grid on the home page. It only appears when NO collection is switched on in the Collections tab. If any collection is shown there, the home page shows those collections instead and everything on this tab is ignored.' },
          fields: [
            t('title', 'Heading', 'The Pieces'),
            { name: 'showCount', label: 'Show the count (e.g. "04 styles")', type: 'checkbox', defaultValue: true },
            t('countLabel', 'Word after the count', 'styles'),
            { name: 'limit', label: 'Maximum products shown', type: 'number', defaultValue: 8, min: 1, max: 24, admin: { description: 'Used only when you have not chosen products below: shows the newest published products, up to this number.' } },
            {
              name: 'featured',
              label: 'Choose products to show',
              type: 'relationship',
              relationTo: 'products',
              hasMany: true,
              admin: { description: 'Pick specific products to show (only published ones appear). The order here is the order on the page. Leave empty to show the newest published products instead.' },
            },
          ],
        },
        {
          label: 'Collections',
          admin: { description: 'Choose which collections appear on the home page and in what order. As soon as one is switched on, the Products section tab is no longer shown on the home page.' },
          fields: [
            { name: 'collectionsList', type: 'ui', admin: { components: { Field: '/components/admin/HomeCollectionsField#HomeCollectionsField' } } },
          ],
        },
        {
          label: 'SEO',
          fields: [seoFields('home page')],
        },
        {
          name: 'notify',
          label: 'Email sign-up',
          fields: [
            { name: 'show', label: 'Show this section', type: 'checkbox', defaultValue: true },
            t('heading', 'Heading', 'New pieces and restocks'),
            { name: 'body', type: 'textarea', defaultValue: "Leave your email and we'll let you know when new suit sets arrive or a sold-out piece returns." },
            t('placeholder', 'Input placeholder', 'Your email address'),
            t('buttonLabel', 'Button label', 'Join'),
          ],
        },
      ],
    },
    shareField('home'),
  ],
}
