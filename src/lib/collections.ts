import type { Payload } from 'payload'
import { imageOf } from './format'
import { snap } from './emergency/snapshot'

// Storefront reads for collections. The Local API skips access rules, so "published only" is stated here every time.
const COL = 'product-collections' as any
const published = { status: { equals: 'published' } }

export type CollectionView = { id: number | string; title: string; slug: string; intro: string; image: { src: string; alt: string } | null; count: number; homeLimit: number; seo: any }

const toView = (d: any, count: number): CollectionView => {
  const img = d.image && typeof d.image === 'object' ? imageOf(d.image, 'full') : null
  return { id: d.id, title: d.title, slug: d.slug, intro: d.intro || '', image: img && img.src ? img : null, count, homeLimit: Number(d.homeLimit) || 4, seo: d.seo ?? null }
}

async function countIn(payload: Payload, id: number | string) {
  return (await payload.count({ collection: 'products', where: { and: [{ status: { equals: 'published' } }, { collections: { equals: id } }] } as any })).totalDocs
}

/** Published collections that have at least one published product, in list order. */
async function listCollectionsLive(payload: Payload, opts: { includeEmpty?: boolean } = {}): Promise<CollectionView[]> {
  const { docs } = await payload.find({ collection: COL, where: published as any, sort: 'order', limit: 100, depth: 1, pagination: false })
  const out: CollectionView[] = []
  for (const d of docs as any[]) { const n = await countIn(payload, d.id); if (n || opts.includeEmpty) out.push(toView(d, n)) }
  return out
}

async function getCollectionLive(payload: Payload, slug: string): Promise<CollectionView | null> {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null
  const { docs } = await payload.find({ collection: COL, where: { and: [published, { slug: { equals: slug } }] } as any, limit: 1, depth: 1, pagination: false })
  return docs[0] ? toView(docs[0], await countIn(payload, (docs[0] as any).id)) : null
}

async function productsOfLive(payload: Payload, collectionId: number | string, limit = 100) {
  const { docs } = await payload.find({ collection: 'products', where: { and: [{ status: { equals: 'published' } }, { collections: { equals: collectionId } }] } as any, sort: 'createdAt', limit, depth: 1, pagination: false })
  return docs as any[]
}

/** Collections staff chose for the home page, in their home order, each with its products. Empty ones are skipped. */
async function featuredCollectionsLive(payload: Payload): Promise<{ collection: CollectionView; products: any[] }[]> {
  const { docs } = await payload.find({ collection: COL, where: { and: [published, { featuredOnHome: { equals: true } }] } as any, sort: 'homeOrder', limit: 12, depth: 1, pagination: false })
  const out: { collection: CollectionView; products: any[] }[] = []
  for (const d of docs as any[]) {
    const products = await productsOfLive(payload, d.id, Number(d.homeLimit) || 4)
    if (products.length) out.push({ collection: toView(d, products.length), products })
  }
  return out
}

// Each public read below is remembered on local disk and served from there if the database cannot answer (read-only storefront fallback).
export const listCollections = (payload: Payload, opts: { includeEmpty?: boolean } = {}) => snap(`collections:list:${opts.includeEmpty ? 'all' : 'published'}`, () => listCollectionsLive(payload, opts))
export const getCollection = (payload: Payload, slug: string) => snap(`collection:${slug}`, () => getCollectionLive(payload, slug))
export const productsOf = (payload: Payload, collectionId: number | string, limit = 100) => snap(`collection-products:${collectionId}:${limit}`, () => productsOfLive(payload, collectionId, limit))
export const featuredCollections = (payload: Payload) => snap('collections:featured', () => featuredCollectionsLive(payload))
