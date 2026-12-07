import { imageOf } from './format'

// Plain, serialisable shapes so server pages can hand them to client components.
export type Pic = { card: string; thumb: string; full: string; alt: string }

export type VariantView = {
  /** The variant row's id, or 'base' for a product that has no variants. */
  id: string
  name: string
  /** Swatch colour, or null when the product has no colour set up. */
  hex: string | null
  stock: number
  pics: Pic[]
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i
const isDoc = (m: unknown): m is Record<string, any> => !!m && typeof m === 'object'

const toPic = (m: any, fallbackAlt: string): Pic => ({
  card: imageOf(m, 'card').src,
  thumb: imageOf(m, 'thumb').src,
  full: imageOf(m, 'full').src,
  alt: m?.alt || fallbackAlt,
})

const picsOf = (list: unknown, alt: string): Pic[] =>
  (Array.isArray(list) ? list : []).filter(isDoc).map((m) => toPic(m, alt)).filter((p) => p.full || p.card)

/**
 * Normalises a product into its colour variants.
 * A product with no variants becomes one 'base' variant, so every page can treat
 * old and new products the same way. Needs the product fetched with depth >= 1.
 */
export function getVariants(p: any): VariantView[] {
  const base = picsOf(p.images, p.title)
  const rows: any[] = Array.isArray(p.variants) ? p.variants : []

  if (rows.length === 0) {
    return [{ id: 'base', name: p.colour || '', hex: null, stock: Math.max(0, p.stock ?? 0), pics: base }]
  }

  return rows.map((v, i) => {
    const own = picsOf(v.images, `${p.title} in ${v.name}`)
    return {
      id: String(v.id ?? i),
      name: v.name || '',
      hex: typeof v.hex === 'string' && HEX.test(v.hex) ? v.hex : null,
      stock: Math.max(0, v.stock ?? 0),
      pics: own.length ? own : base,
    }
  })
}

export const totalStock = (variants: VariantView[]) => variants.reduce((n, v) => n + v.stock, 0)

/** First variant that is in stock, else the first one. Used as the card's starting colour. */
export const defaultVariantIndex = (variants: VariantView[]) => {
  const i = variants.findIndex((v) => v.stock > 0)
  return i === -1 ? 0 : i
}