/**
 * Adds colour variants to existing products, so the swatches, image swap, enlarge
 * button and per-colour bag can be tested without uploading new photos.
 *
 *   npm run seed:variants          every product gets one variant per colour in the catalogue,
 *                                  each using that colour's existing photo (best for UAT)
 *   npm run seed:variants -- --own every product gets a single variant: its own colour and photo
 *
 * Safe to re-run: products that already have variants are skipped, and nothing is deleted.
 * Stock is copied from the product each colour came from. Edit it in the admin afterwards.
 */
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { getPayload } from 'payload'
import config from './payload.config'

const OWN_ONLY = process.argv.includes('--own')

// Known swatch colours. Anything else is sampled from the product's photo.
const KNOWN: Record<string, string> = {
  'dusty rose': '#c9959a',
  'mint green': '#a8d5ba',
  'powder blue': '#b0c8e0',
  'soft peach': '#f2c4a8',
}

const toHex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')

/** Average colour of the photo, used when a colour has no entry in KNOWN. */
async function sampleHex(media: any): Promise<string | null> {
  try {
    const file = path.resolve(process.cwd(), 'media', media.filename)
    if (!fs.existsSync(file)) return null
    const { data } = await sharp(file).resize(1, 1).raw().toBuffer({ resolveWithObject: true })
    return toHex(data[0], data[1], data[2])
  } catch {
    return null
  }
}

const run = async () => {
  console.log('Connecting to database...')
  const payload = await getPayload({ config })

  // depth 1 so each photo comes back as a document (we need its filename), not just an id.
  const { docs } = await payload.find({ collection: 'products', limit: 200, depth: 1, sort: 'createdAt' })
  if (docs.length === 0) {
    console.log('No products found. Run `npm run seed` first.')
    return
  }

  // One entry per colour: the name, swatch colour, stock and photo ids of the product it comes from.
  const colours: { name: string; hex: string; stock: number; images: number[]; productId: number }[] = []
  for (const p of docs as any[]) {
    const name: string = p.colour || p.title
    const photos = (p.images || []).filter((m: any) => m && typeof m === 'object')
    const hex = KNOWN[name.toLowerCase()] ?? (photos[0] ? await sampleHex(photos[0]) : null) ?? '#cccccc'
    if (!KNOWN[name.toLowerCase()]) console.log(`  swatch for "${name}" taken from its photo: ${hex}`)
    colours.push({
      name,
      hex,
      stock: p.stock ?? 0,
      images: photos.map((m: any) => m.id),
      productId: p.id,
    })
  }

  for (const p of docs as any[]) {
    if (Array.isArray(p.variants) && p.variants.length > 0) {
      console.log(`skip ${p.title} (already has ${p.variants.length} variants)`)
      continue
    }

    const source = OWN_ONLY ? colours.filter((c) => c.productId === p.id) : colours
    const variants = source.map((c) => ({ name: c.name, hex: c.hex, stock: c.stock, images: c.images }))

    await payload.update({
      collection: 'products',
      id: p.id,
      data: { variants } as any,
    })
    console.log(`updated ${p.title}: ${variants.map((v) => v.name).join(', ')}`)
  }

  console.log('Variants added.')
}

// Top-level await: `payload run` exits as soon as the script finishes loading,
// so a bare `run()` would be cut off before doing any work.
try {
  await run()
  process.exit(0)
} catch (err) {
  console.error('Variant seed failed:', err)
  process.exit(1)
}