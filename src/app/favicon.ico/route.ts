import { readFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import { iconResponse, siteIconPng } from '@/lib/siteIcon'

let fallback: Buffer | null = null

// Browsers ask for /favicon.ico by default. Serves the CMS site icon (a PNG, which every browser accepts here). When no icon is set
// it serves the shop logo as a square icon instead of a slow 404 on every first visit.
export async function GET(request: Request) {
  const png = await siteIconPng(48, new URL(request.url).origin)
  if (png) return iconResponse(png)
  try {
    fallback ??= await sharp(await readFile(path.join(process.cwd(), 'public', 'satsuki-logo.png'))).resize(48, 48, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
    return iconResponse(fallback)
  } catch {
    return iconResponse(null)
  }
}
