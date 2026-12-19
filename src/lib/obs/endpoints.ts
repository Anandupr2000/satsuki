import type { CollectionConfig, Endpoint, GlobalConfig } from 'payload'
import { withCapture } from './route'

/**
 * Wraps custom Payload endpoints so a 5xx answer or an unexpected exception is recorded (4xx is never an error).
 * Payload's own afterError hook only sees failures inside collection operations: an endpoint that catches its error and
 * returns its own 500 would otherwise be invisible.
 */
const wrap = (slug: string, endpoints?: Endpoint[]): Endpoint[] | undefined =>
  endpoints?.map((e) => ({ ...e, handler: withCapture(`endpoint:${slug}`, e.handler as any) as any }))

export const captureCollectionEndpoints = (cols: CollectionConfig[]): CollectionConfig[] =>
  cols.map((c) => (Array.isArray(c.endpoints) && c.endpoints.length ? { ...c, endpoints: wrap(c.slug, c.endpoints) } : c))

export const captureGlobalEndpoints = (globals: GlobalConfig[]): GlobalConfig[] =>
  globals.map((g) => (Array.isArray(g.endpoints) && g.endpoints.length ? { ...g, endpoints: wrap(g.slug, g.endpoints) } : g))
