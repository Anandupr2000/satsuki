import { NextResponse, type NextRequest } from 'next/server'
import { PREVIEW_HEADER } from './lib/preview'

// Marks `?preview=1` requests so layouts (which cannot see the address) know too. The mark alone grants nothing: isPreview() checks for staff.
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers)
  headers.set(PREVIEW_HEADER, '1')
  return NextResponse.next({ request: { headers } })
}

export const config = {
  matcher: [{ source: '/((?!api|admin|_next).*)', has: [{ type: 'query', key: 'preview', value: '1' }] }],
}
