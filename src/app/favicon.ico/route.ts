import { iconResponse, siteIconPng } from '@/lib/siteIcon'

// Browsers ask for /favicon.ico by default. Serves the CMS site icon (a PNG, which every browser accepts here); 404 when none is set.
export async function GET(request: Request) {
  return iconResponse(await siteIconPng(48, new URL(request.url).origin))
}
