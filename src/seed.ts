/**
 * Seeds Collection One using the product photos from the current SATSUKI site.
 * Run once after `npm install`:  npm run seed
 * Prices and stock below are PLACEHOLDERS: change them in the admin panel.
 */
import { getPayload } from 'payload'
import config from './payload.config'

const BASE = 'https://satsuki.lovable.app/__l5e/assets-v1'
const products = [
  { title: 'Dusty Rose', img: `${BASE}/e28f8a33-152e-4fa8-b51a-df37b33ee5c9/dusty-rose-embroidered-suit.jpg`, file: 'dusty-rose.jpg' },
  { title: 'Mint Green', img: `${BASE}/bcf462e3-b427-49d6-9365-adbe138e748e/mint-embroidered-suit.jpg`, file: 'mint-green.jpg' },
  { title: 'Powder Blue', img: `${BASE}/ad3eba80-04c9-4bcf-ae38-e715ee9b5b82/powder-blue-embroidered-suit.jpg`, file: 'powder-blue.jpg' },
  { title: 'Soft Peach', img: `${BASE}/f9254b7c-d699-4530-972a-5d10d9d338be/peach-embroidered-suit.jpg`, file: 'soft-peach.jpg' },
]

const paragraph = (text: string) => ({
  root: {
    type: 'root', format: '', indent: 0, version: 1, direction: 'ltr',
    children: [
      {
        type: 'paragraph', format: '', indent: 0, version: 1, direction: 'ltr',
        children: [{ type: 'text', text, format: 0, detail: 0, mode: 'normal', style: '', version: 1 }],
      },
    ],
  },
})

const run = async () => {
  console.log('Connecting to database...')
  const payload = await getPayload({ config })

  for (const p of products) {
    const exists = await payload.find({ collection: 'products', where: { title: { equals: p.title } }, limit: 1 })
    if (exists.totalDocs) { console.log(`skip ${p.title}`); continue }

    const res = await fetch(p.img)
    if (!res.ok) throw new Error(`Could not download ${p.img}`)
    const data = Buffer.from(await res.arrayBuffer())

    const media = await payload.create({
      collection: 'media',
      data: { alt: `${p.title} embroidered unstitched salwar suit set` },
      file: { data, mimetype: 'image/jpeg', name: p.file, size: data.length },
    })

    await payload.create({
      collection: 'products',
      data: {
        title: p.title,
        colour: p.title,
        tagline: 'Floral embroidered suit set',
        status: 'published',
        price: 2499,         // placeholder, edit in admin
        compareAtPrice: null,
        stock: 10,           // placeholder, edit in admin
        images: [media.id],
        description: paragraph(
          'An embroidered unstitched salwar suit set, selected in Kerala. Take it to your tailor and have it made to your measurements.',
        ),
        details: [
          { label: 'Style', value: 'Unstitched salwar suit set' },
          { label: 'Work', value: 'Floral embroidery' },
          { label: 'Care', value: 'Dry clean recommended' },
        ],
      } as any,
    })
    console.log(`created ${p.title}`)
  }

  console.log('Seed complete.')
}

// Top-level await: `payload run` exits as soon as the script finishes loading,
// so a bare `run()` would be cut off before doing any work.
try {
  await run()
  process.exit(0)
} catch (err) {
  console.error('Seed failed:', err)
  process.exit(1)
}