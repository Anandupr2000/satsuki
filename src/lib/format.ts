export const inr = (n: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n)

export const INSTAGRAM_URL = 'https://www.instagram.com/satsuki.co'

type MediaLike = { url?: string | null; alt?: string | null; sizes?: Record<string, { url?: string | null }> } | number | string | null | undefined

// 'full' returns the original uploaded file (use for hero and product galleries).
// 'card' / 'thumb' return the smaller cropped versions (use for grids and the bag).
export const imageOf = (m: MediaLike, size: 'thumb' | 'card' | 'full' = 'card') => {
  if (!m || typeof m !== 'object') return { src: '', alt: '' }
  if (size === 'full') return { src: m.url || '', alt: m.alt || '' }
  return { src: m.sizes?.[size]?.url || m.url || '', alt: m.alt || '' }
}