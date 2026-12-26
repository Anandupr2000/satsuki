import type { GlobalConfig, Field } from 'payload'
import { dropCacheHook } from '../lib/cache'
import { isAdminUser } from '../lib/access'
import { seoFields } from '../fields/seo'
import { previewField } from '../fields/preview'

const hex = (value?: string | null) =>
  !value || /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) || 'Use a hex colour such as #774b30'

const colour = (name: string, label: string, def: string): Field => ({
  name,
  label,
  type: 'text',
  defaultValue: def,
  validate: hex,
  admin: {
    placeholder: def,
    description: 'Pick a colour, or type a hex code, e.g. ' + def,
    components: { Field: '/components/admin/ColourField#ColourField' },
  },
})

const t = (name: string, label: string, def: string, description?: string): Field => ({
  name,
  label,
  type: 'text',
  defaultValue: def,
  admin: description ? { description } : undefined,
})

const linkFields: Field[] = [
  { name: 'label', type: 'text', required: true },
  { name: 'url', type: 'text', required: true, admin: { description: '/shop for pages on this site, or a full https:// link' } },
  { name: 'newTab', label: 'Open in a new tab', type: 'checkbox', defaultValue: false },
]

export const SiteSettings: GlobalConfig = {
  slug: 'site-settings',
  hooks: { afterChange: [dropCacheHook] },
  label: 'Site settings',
  admin: { group: 'Content', description: 'Brand, header, footer, colours and every piece of store text.' },
  access: { read: () => true },
  versions: { drafts: true, max: 25 },
  fields: [
    {
      type: 'tabs',
      tabs: [
        {
          label: 'Brand',
          fields: [
            { name: 'brandPreview', type: 'ui', admin: { components: { Field: '/components/admin/BrandPreview#BrandPreview' } } },
            t('brandName', 'Brand name', 'SATSUKI'),
            {
              name: 'logo',
              type: 'upload',
              relationTo: 'media',
              admin: { description: 'Used in the header and footer. Leave empty to use /public/satsuki-logo.png' },
            },
            {
              name: 'favicon',
              label: 'Site icon (favicon)',
              type: 'upload',
              relationTo: 'media',
              admin: { description: 'The small icon in the browser tab, bookmarks and the phone home screen. Upload ONE square picture, at least 512×512 px (PNG, SVG or JPG). The site makes every size it needs (16 to 512 px) from it. Leave empty for no icon.' },
            },
          ],
        },
        {
          name: 'seo',
          label: 'SEO',
          fields: [
            { name: 'sharePreview', type: 'ui', admin: { components: { Field: '/components/admin/SharePreview#SharePreview' } } },
            t('title', 'Site title', 'SATSUKI — Embroidered unstitched salwar suit sets'),
            { name: 'description', type: 'textarea', defaultValue: 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.' },
            { name: 'ogImage', label: 'Default sharing image', type: 'upload', relationTo: 'media', admin: { description: 'Shown when a page without its own sharing image is shared. Best size 1200×630 px.' } },
            { name: 'twitterHandle', label: 'X / Twitter handle (optional)', type: 'text', maxLength: 30, admin: { description: 'Without the @, for example satsuki_co. Credits shared links to your account. Leave empty to omit.' } },
            seoFields('shop page', 'shop', 'Shop page (/shop)'),
            seoFields('collections list page', 'collections', 'Collections list page (/collections)'),
          ],
        },
        {
          name: 'header',
          label: 'Header',
          fields: [
            previewField('preview', [{ label: 'home page', href: '/' }]),
            { name: 'navLinks', label: 'Navigation links', type: 'array', fields: linkFields, defaultValue: [{ label: 'Shop', url: '/shop', newTab: false }] },
            t('bagLabel', 'Bag link label', 'Bag'),
            {
              type: 'row',
              fields: [
                { name: 'showButton', label: 'Show outlined button', type: 'checkbox', defaultValue: true },
                t('buttonLabel', 'Button label', 'Instagram'),
                t('buttonUrl', 'Button link', 'https://www.instagram.com/satsuki.co'),
                { name: 'buttonNewTab', label: 'Open in a new tab', type: 'checkbox', defaultValue: true },
              ],
            },
          ],
        },
        {
          name: 'footer',
          label: 'Footer',
          fields: [
            previewField('preview', [{ label: 'home page', href: '/' }]),
            t('tagline', 'Line under the logo', 'Selected in Kerala'),
            t('copyright', 'Copyright line', '© {year} Satsuki. All rights reserved.', 'Shown at the bottom of every page. {year} becomes the current year. Leave empty to hide.'),
            { name: 'links', type: 'array', fields: linkFields, defaultValue: [{ label: '@satsuki.co on Instagram', url: 'https://www.instagram.com/satsuki.co', newTab: true }] },
          ],
        },
        {
          label: 'Custom CSS',
          fields: [
            previewField('previewCss', [{ label: 'home page', href: '/' }, { label: 'shop page', href: '/shop' }, { label: 'product page', href: ':product' }]),
            {
              name: 'customCss',
              label: 'Extra CSS for the whole storefront',
              type: 'code',
              admin: {
                language: 'css',
                description: 'Advanced. Super Administrator only. Added after the built-in styles, so it can override any of them (for example .hero, .btn, .grid or the variables --paper, --brand). External addresses, @import and HTML are removed automatically. An error here only affects how pages look; clear the box to go back to the default design.',
              },
              access: { create: ({ req }) => isAdminUser(req.user), update: ({ req }) => isAdminUser(req.user) },
            },
          ],
        },
        {
          name: 'theme',
          label: 'Colours',
          fields: [
            previewField('preview', [{ label: 'home page', href: '/' }, { label: 'shop page', href: '/shop' }, { label: 'product page', href: ':product' }]),
            colour('paper', 'Page background', '#f8f0e7'),
            colour('band', 'Section band background', '#efe6db'),
            colour('ink', 'Main text', '#3f2a1c'),
            colour('muted', 'Secondary text', '#7b5e4d'),
            colour('brand', 'Buttons and accents', '#774b30'),
          ],
        },
        {
          name: 'text',
          label: 'Store text',
          fields: [
            { type: 'collapsible', label: 'Shop page', fields: [
              previewField('previewShop', [{ label: 'shop page', href: '/shop' }]),
              t('shopTitle', 'Page title', 'Collection One'),
              t('shopEmpty', 'Message when there are no products', 'No pieces are available right now. Check back soon.'),
            ] },
            { type: 'collapsible', label: 'Product page', fields: [
              previewField('previewProduct', [{ label: 'product page', href: ':product' }]),
              t('addToBag', 'Add button', 'Add to bag'),
              t('addedToBag', 'Button after adding', 'Added to bag'),
              t('soldOut', 'Sold out label', 'Sold out'),
              t('inStock', 'In stock label', 'In stock'),
              t('lowStock', 'Low stock label', 'Only {n} left', 'Use {n} for the number of pieces left (shown when 3 or fewer).'),
              t('productNote', 'Note after stock label', 'Unstitched, ready to be tailored'),
              t('bagLink', 'Bag link under the add button', 'View bag and checkout', 'Shown on the product page once anything is in the bag. The number of items is added after it.'),
              t('colourLabel', 'Colour label', 'Colour'),
              t('enlargeImage', 'Enlarge button label', 'Enlarge image', 'Read by screen readers; the button itself shows an icon.'),
              t('closeImage', 'Close button label', 'Close'),
              t('previousImage', 'Previous photo label', 'Previous photo'),
              t('nextImage', 'Next photo label', 'Next photo'),
            ] },
            { type: 'collapsible', label: 'Back-in-stock form (sold-out pieces)', fields: [
              previewField('previewRestock', [], 'This form shows only on a sold-out product page. Open that product and use its Preview button.'),
              t('notifyLabel', 'Heading above the email box', 'Email me when it is back'),
              t('notifyPlaceholder', 'Email box placeholder', 'Your email'),
              t('notifyButton', 'Button', 'Notify me'),
              t('notifySaving', 'Button while sending', 'Saving…'),
              t('notifySuccess', 'Success message', 'Thank you. We will email you once if it comes back.'),
              t('notifyInvalid', 'Invalid email message', 'Please enter a valid email address.'),
              t('notifyReload', 'Outdated page message', 'Please reload the page and try again.'),
              t('notifyError', 'Error message', 'Something went wrong. Please try again.'),
            ] },
            { type: 'collapsible', label: 'Bag', fields: [
              previewField('previewBag', [{ label: 'bag', href: '/cart' }]),
              t('cartTitle', 'Page title', 'Your bag'),
              t('cartEmpty', 'Empty bag message', 'Your bag is empty.'),
              t('cartEmptyButton', 'Empty bag button', 'Browse the collection'),
              t('subtotalLabel', 'Subtotal label', 'Subtotal'),
              t('shippingNote', 'Note under subtotal', 'Review your order total before paying at checkout.'),
              t('checkoutButton', 'Checkout button', 'Checkout'),
              t('checkoutBusy', 'Checkout button while loading', 'Redirecting to payment'),
              t('removeLabel', 'Remove link', 'Remove'),
              t('cartAccountOptInLabel', 'Account checkbox label', 'Create an account for faster access to your orders', 'Shown to shoppers who are not signed in. The box is never ticked for them and never required.'),
              t('cartAccountOptInDescription', 'Account checkbox explanation', 'Choose this if you would like to set a password and view your orders in one place after your payment is confirmed.', 'Shown under the checkbox label.'),
            ] },
            { type: 'collapsible', label: 'Email sign-up messages', fields: [
              previewField('previewSignup', [{ label: 'home page', href: '/' }]),
              t('subscribeJoining', 'Button while sending', 'Joining'),
              t('subscribeSuccess', 'Success message', "Thank you. We'll email you about new pieces and restocks."),
              t('subscribeInvalid', 'Invalid email message', 'Enter a valid email address and try again.'),
              t('subscribeError', 'Error message', 'Something went wrong. Please try again.'),
            ] },
          ],
        },
      ],
    },
  ],
}