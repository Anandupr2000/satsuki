import type { GlobalConfig, Field } from 'payload'

const t = (name: string, label: string, def: string, description?: string): Field => ({
  name,
  label,
  type: 'text',
  defaultValue: def,
  admin: description ? { description } : undefined,
})

export const HomePage: GlobalConfig = {
  slug: 'home-page',
  label: 'Home page',
  admin: { group: 'Content', description: 'Everything on the home page.' },
  access: { read: () => true },
  fields: [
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
            t('buttonLabel', 'Button label', 'Shop the collection', 'Leave empty to hide the button.'),
            t('buttonUrl', 'Button link', '/shop'),
          ],
        },
        {
          name: 'products',
          label: 'Products section',
          fields: [
            t('title', 'Heading', 'The Pieces'),
            { name: 'showCount', label: 'Show the count (e.g. "04 styles")', type: 'checkbox', defaultValue: true },
            t('countLabel', 'Word after the count', 'styles'),
            { name: 'limit', label: 'Maximum products shown', type: 'number', defaultValue: 8, min: 1, max: 24 },
            {
              name: 'featured',
              label: 'Choose products to show',
              type: 'relationship',
              relationTo: 'products',
              hasMany: true,
              admin: { description: 'Leave empty to show the newest published products. The order here is the order on the page.' },
            },
          ],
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
  ],
}