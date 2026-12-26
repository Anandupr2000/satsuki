import { unstable_cache, revalidateTag } from 'next/cache'
import { after } from 'next/server.js'
import { isPreview } from './preview'

/** Tag shared by cached CMS content (site settings, home page, account text, catalogue). Saved in the CMS => dropped here. */
export const CONTENT_TAG = 'cms-content'
/** Safety net if an invalidation is ever missed (for example a change made straight in the database). */
const FALLBACK_SECONDS = 300
/** The catalogue (products, collections, stock) changes more often, so its safety-net window is shorter. */
export const CATALOGUE_SECONDS = 60

/**
 * Remembers a CMS read between requests so pages do not query the database every time. Outside a Next request (scripts, tests)
 * the cache is unavailable, so it just runs the read. Errors from `load` itself are NOT retried, and are never cached.
 */
export async function cachedRead<T>(key: string, load: () => Promise<T>, seconds = FALLBACK_SECONDS): Promise<T> {
  if (await isPreview()) return load() // drafts are never cached
  let cached: () => Promise<T>
  try {
    cached = unstable_cache(load, [key], { tags: [CONTENT_TAG], revalidate: seconds })
  } catch {
    return load()
  }
  try {
    return await cached()
  } catch (e: any) {
    if (/incrementalCache|static generation store/i.test(String(e?.message))) return load()
    throw e
  }
}

/** Payload hook helper: call after a CMS change so the next page view reads fresh content. Safe outside a Next request. */
export function dropContentCache() {
  try { revalidateTag(CONTENT_TAG, { expire: 0 }) } catch { /* not in a Next request (seed, scripts): nothing cached to drop */ }
}
/**
 * For writes that bypass Payload hooks, such as stock changes during checkout. Runs after the response is sent, so the
 * transaction has committed and the old stock cannot be cached again.
 */
export function dropContentCacheAfterResponse() {
  try { after(dropContentCache) } catch { dropContentCache() } // outside a request (scripts, tests)
}
export const dropCacheHook = async ({ doc }: { doc?: any }) => { dropContentCache(); return doc }
