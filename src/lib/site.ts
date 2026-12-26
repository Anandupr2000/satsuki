import { getPayloadClient } from './payload'
import { cachedRead } from './cache'
import { isPreview } from './preview'
import { snap } from './emergency/snapshot'

export const SITE_DEFAULTS = {
  brandName: 'SATSUKI',
  seo: {
    title: 'SATSUKI — Embroidered unstitched salwar suit sets',
    description: 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.',
  },
  header: {
    navLinks: [{ label: 'Shop', url: '/shop', newTab: false }],
    bagLabel: 'Bag',
    showButton: true,
    buttonLabel: 'Instagram',
    buttonUrl: 'https://www.instagram.com/satsuki.co',
    buttonNewTab: true,
  },
  footer: {
    tagline: 'Selected in Kerala',
    copyright: '© {year} Satsuki. All rights reserved.',
    links: [{ label: '@satsuki.co on Instagram', url: 'https://www.instagram.com/satsuki.co', newTab: true }],
  },
  customCss: '',
  theme: { paper: '#f8f0e7', band: '#efe6db', ink: '#3f2a1c', muted: '#7b5e4d', brand: '#774b30' },
  text: {
    shopTitle: 'Collection One',
    shopEmpty: 'No pieces are available right now. Check back soon.',
    addToBag: 'Add to bag',
    addedToBag: 'Added to bag',
    soldOut: 'Sold out',
    inStock: 'In stock',
    lowStock: 'Only {n} left',
    productNote: 'Unstitched, ready to be tailored',
    bagLink: 'View bag and checkout',
    notifyLabel: 'Email me when it is back',
    notifyPlaceholder: 'Your email',
    notifyButton: 'Notify me',
    notifySaving: 'Saving…',
    notifySuccess: 'Thank you. We will email you once if it comes back.',
    notifyInvalid: 'Please enter a valid email address.',
    notifyReload: 'Please reload the page and try again.',
    notifyError: 'Something went wrong. Please try again.',
    colourLabel: 'Colour',
    enlargeImage: 'Enlarge image',
    closeImage: 'Close',
    previousImage: 'Previous photo',
    nextImage: 'Next photo',
    cartTitle: 'Your bag',
    cartEmpty: 'Your bag is empty.',
    cartEmptyButton: 'Browse the collection',
    subtotalLabel: 'Subtotal',
    shippingNote: 'Review your order total before paying at checkout.',
    checkoutButton: 'Checkout',
    checkoutBusy: 'Redirecting to payment',
    removeLabel: 'Remove',
    cartAccountOptInLabel: 'Create an account for faster access to your orders',
    cartAccountOptInDescription: 'Choose this if you would like to set a password and view your orders in one place after your payment is confirmed.',
    orderTitle: 'Thank you.',
    orderBody: "Your payment went through. A receipt is on its way to your email, and we'll write again when your order ships.",
    orderButton: 'Keep browsing',
    subscribeJoining: 'Joining',
    subscribeSuccess: "Thank you. We'll email you about new pieces and restocks.",
    subscribeInvalid: 'Enter a valid email address and try again.',
    subscribeError: 'Something went wrong. Please try again.',
  },
}

export const HOME_DEFAULTS = {
  hero: {
    eyebrow: '',
    heading: 'Collection One',
    subheading: 'Embroidered unstitched salwar suit sets, selected in Kerala and ready to be made yours.',
    buttonLabel: 'Shop the collection',
    buttonUrl: '/shop',
  },
  products: { title: 'The Pieces', showCount: true, countLabel: 'styles', limit: 8 },
  notify: {
    show: true,
    heading: 'New pieces and restocks',
    body: "Leave your email and we'll let you know when new suit sets arrive or a sold-out piece returns.",
    placeholder: 'Your email address',
    buttonLabel: 'Join',
  },
}

// Fills any empty CMS field with its default so the site never shows blanks.
function merge<T>(def: T, val: any): T {
  if (Array.isArray(def)) return (Array.isArray(val) && val.length ? val : def) as T
  if (def && typeof def === 'object') {
    const out: any = {}
    for (const k of Object.keys(def as object)) out[k] = merge((def as any)[k], val?.[k])
    return out
  }
  return (val === null || val === undefined || val === '' ? def : val) as T
}

export type SiteData = typeof SITE_DEFAULTS & { logoUrl: string; logoAlt: string; logoWidth: number; logoHeight: number; ogImageUrl: string; ogImageWidth: number; ogImageHeight: number; ogImageAlt: string; twitterHandle: string; faviconUrl: string; faviconVersion: string; shopSeo: any; collectionsSeo: any }
export type HomeData = typeof HOME_DEFAULTS & { heroImage: any; featuredIds: number[]; seo: any }

export async function getSite(): Promise<SiteData> {
  let raw: any = {}
  const draft = await isPreview()
  try {
    raw = await snap('global:site-settings', () => cachedRead('site-settings', async () => (await (await getPayloadClient()) as any).findGlobal({ slug: 'site-settings', depth: 1, draft })))
  } catch {}
  const merged = merge(SITE_DEFAULTS, raw)
  const logo = raw?.logo && typeof raw.logo === 'object' ? raw.logo : null
  const fav = raw?.favicon && typeof raw.favicon === 'object' ? raw.favicon : null
  const og = raw?.seo?.ogImage && typeof raw.seo.ogImage === 'object' ? raw.seo.ogImage : null
  return { ...merged, logoUrl: logo?.url || '/satsuki-logo.png', logoAlt: logo?.alt || merged.brandName, logoWidth: logo?.url ? logo.width || 0 : 359, logoHeight: logo?.url ? logo.height || 0 : 80, ogImageUrl: og?.url || '', ogImageWidth: og?.width || 0, ogImageHeight: og?.height || 0, ogImageAlt: og?.alt || '', twitterHandle: String(raw?.seo?.twitterHandle || ''), faviconUrl: fav?.url || '', faviconVersion: String(fav?.updatedAt || fav?.id || ''), shopSeo: raw?.seo?.shop ?? null, collectionsSeo: raw?.seo?.collections ?? null }
}

export async function getHome(): Promise<HomeData> {
  let raw: any = {}
  const draft = await isPreview()
  try {
    raw = await snap('global:home-page', () => cachedRead('home-page', async () => (await (await getPayloadClient()) as any).findGlobal({ slug: 'home-page', depth: 1, draft })))
  } catch {}
  const merged = merge(HOME_DEFAULTS, raw)
  const heroImage = raw?.hero?.image && typeof raw.hero.image === 'object' ? raw.hero.image : null
  const featuredIds: number[] = (raw?.products?.featured || []).map((f: any) => (typeof f === 'object' ? f.id : f))
  return { ...merged, heroImage, featuredIds, seo: raw?.seo ?? null }
}

export const fill = (s: string, n: number) => s.replace('{n}', String(n))