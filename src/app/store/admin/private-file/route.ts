import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { getPayloadClient } from '@/lib/payload'
import { recordAudit } from '@/lib/rbac/audit'
import { sameOrigin, networkOf } from '@/lib/rbac/audit-store/export'
import { canOpenPrivateFile, PRIVATE_FILES, signFileLink, verifyFileLink } from '@/lib/rbac/files'
import { withCapture } from '@/lib/obs/route'
import { captureError } from '@/lib/obs/capture'

export const dynamic = 'force-dynamic'
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const SAFE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp'])
const secret = () => process.env.PAYLOAD_SECRET || ''
const who = async (payload: any, req: Request) => { try { return (await payload.auth({ headers: req.headers })).user as any } catch { return null } }
const fileOf = async (payload: any, collection: string, id: string) => { try { return await payload.findByID({ collection, id, depth: 0, overrideAccess: true }) } catch { return null } }

/** Mint a 5-minute link for one file. Needs a signed-in member of staff holding the file's permission. */
async function handlePOST(req: Request) {
  if (!sameOrigin(req.headers)) return json({ message: 'Request not allowed.' }, 403)
  const payload = await getPayloadClient()
  const user = await who(payload, req)
  let body: any = {}; try { body = await req.json() } catch { /* empty */ }
  const collection = String(body?.collection ?? ''), id = String(body?.id ?? '')
  if (!canOpenPrivateFile(user, collection)) return json({ message: 'You do not have permission to do that.' }, 403)
  if (!(await fileOf(payload, collection, id))) return json({ message: 'File not found.' }, 404)
  const { exp, sig } = signFileLink(secret(), { userId: user.id, collection, id }, Date.now())
  return json({ url: `/store/admin/private-file?c=${encodeURIComponent(collection)}&id=${encodeURIComponent(id)}&exp=${exp}&sig=${sig}`, expiresAt: new Date(exp).toISOString() })
}

/** Open a file with a valid short-lived link, signed in as the person it was issued to. Every open is audited. */
async function handleGET(req: Request) {
  const payload = await getPayloadClient()
  const user = await who(payload, req)
  const q = new URL(req.url).searchParams
  const collection = String(q.get('c') ?? ''), id = String(q.get('id') ?? '')
  if (!canOpenPrivateFile(user, collection) || !verifyFileLink(secret(), { userId: user.id, collection, id }, q.get('exp'), q.get('sig'))) return json({ message: 'This link is not valid or has expired.' }, 403)
  const doc = await fileOf(payload, collection, id)
  if (!doc?.filename) return json({ message: 'File not found.' }, 404)
  try { await recordAudit(user, { category: 'security', action: 'security.access.restricted', resource: { type: 'restricted-record' }, after: { area: PRIVATE_FILES[collection].area, recordType: collection }, network: networkOf(req.headers) }) }
  catch (error) { captureError({ category: 'cms_admin', severity: 'error', module: 'private-file', operation: 'access-audit', error }); return json({ message: 'The access record could not be saved, so the file was not opened.' }, 503) } // fail closed
  const dir = (payload as any).collections[collection].config.upload.staticDir as string
  let data: Buffer
  try { data = await readFile(path.join(dir, path.basename(String(doc.filename)))) } catch { return json({ message: 'File not found.' }, 404) }
  const type = SAFE_TYPES.has(doc.mimeType) ? doc.mimeType : 'application/octet-stream'
  return new Response(new Uint8Array(data), { status: 200, headers: {
    'Content-Type': type, 'Content-Disposition': `inline; filename="${path.basename(String(doc.filename)).replace(/[^A-Za-z0-9._-]/g, '_')}"`,
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Referrer-Policy': 'no-referrer',
  } })
}

export const POST = withCapture('private-file', handlePOST, 'cms_admin')
export const GET = withCapture('private-file', handleGET, 'cms_admin')
