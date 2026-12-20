import { isStaffUser } from './access'

/**
 * Drafts and the old `status` field live side by side. `status` is what the storefront filters on (and what scripts and
 * tests set); Payload's `_status` is what the Save draft / Publish buttons change. This keeps the two in step:
 *  - a save from the admin screen follows the buttons: Publish => status 'published', Save draft / Unpublish => 'draft'
 *    (a collection can also be 'archived', which the buttons never change);
 *  - any other save (scripts, tests, the server) that says status 'published' is published too.
 * The storefront reads only the published copy, so a pending draft is never shown to shoppers.
 */
export function mirrorStatus(opts: { allowArchived?: boolean } = {}) {
  return ({ data, req }: { data?: any; req: any }) => {
    if (!data) return data
    // The admin screen (and REST) always sends the button state; scripts, tests and server code do not. Only the former follows the buttons.
    const fromButtons = Boolean(req?.data?._status) || String(req?.query?.draft) === 'true'
    if (isStaffUser(req?.user) && fromButtons) {
      if (!(opts.allowArchived && data.status === 'archived')) data.status = data._status === 'published' ? 'published' : 'draft'
    } else if (data.status === 'published' && data._status !== 'published') {
      data._status = 'published'
    }
    return data
  }
}

type Stocked = { id?: string; stock?: number } & Record<string, any>

/**
 * Stock changes with every sale, but a draft is a snapshot. When staff publish a draft they did not touch the stock
 * fields of, the live stock wins. Fields they DID change keep their value (that is a deliberate adjustment).
 * `loaded` is the version the form was opened from; `live` is the current published row.
 */
export function reconcileStock<T extends { stock?: number; variants?: Stocked[] | null }>(data: T, loaded: any, live: any): T {
  if (!data || !loaded || !live) return data
  if (typeof data.stock === 'number' && data.stock === loaded.stock && typeof live.stock === 'number') data.stock = live.stock
  if (Array.isArray(data.variants)) {
    data.variants = data.variants.map((v) => {
      const was = (loaded.variants as Stocked[] | undefined)?.find((x) => x.id && x.id === v.id)
      const now = (live.variants as Stocked[] | undefined)?.find((x) => x.id && x.id === v.id)
      return was && now && v.stock === was.stock && typeof now.stock === 'number' ? { ...v, stock: now.stock } : v
    })
  }
  return data
}
