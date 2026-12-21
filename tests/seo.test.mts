import test from 'node:test'
import assert from 'node:assert/strict'
import { seoMetadata } from '../src/lib/seo.ts'

const site: any = { brandName: 'SATSUKI', ogImageUrl: '/og.jpg', ogImageWidth: 1200, ogImageHeight: 630, ogImageAlt: 'Shop', twitterHandle: '' }

test('default image carries size, alt, site name and locale', () => {
  const m: any = seoMetadata({ title: 'T', site })
  assert.deepEqual(m.openGraph.images[0], { url: '/og.jpg', width: 1200, height: 630, alt: 'Shop' })
  assert.equal(m.openGraph.siteName, 'SATSUKI')
  assert.equal(m.openGraph.locale, 'en_IN')
})

test('twitter:site only when a handle is set, @ normalised', () => {
  assert.equal((seoMetadata({ title: 'T', site }) as any).twitter.site, undefined)
  assert.equal((seoMetadata({ title: 'T', site: { ...site, twitterHandle: '@satsuki' } }) as any).twitter.site, '@satsuki')
  assert.equal((seoMetadata({ title: 'T', site: { ...site, twitterHandle: 'satsuki' } }) as any).twitter.site, '@satsuki')
})

test('page image without dimensions falls back to title as alt', () => {
  const m: any = seoMetadata({ title: 'Page', image: '/p.jpg', site })
  assert.deepEqual(m.openGraph.images[0], { url: '/p.jpg', alt: 'Page' })
})
