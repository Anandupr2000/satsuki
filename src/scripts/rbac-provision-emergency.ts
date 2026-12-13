// Invites the protected emergency Super Administrator (no credential file, no generated password). Dry run unless --apply:
//   EMERGENCY_SA_EMAIL=emergency@example.org INVITED_BY_EMAIL=you@example.org npm run rbac:provision-emergency -- --apply
// INVITED_BY_EMAIL must be an existing ACTIVE Super Administrator. The invitation link is emailed to EMERGENCY_SA_EMAIL.
import { getPayload } from 'payload'
import config from '../payload.config'
import { inviteEmergencySuperAdmin } from '../lib/rbac/emergency'

const apply = process.argv.includes('--apply')
const email = process.env.EMERGENCY_SA_EMAIL || ''
const by = (process.env.INVITED_BY_EMAIL || '').trim().toLowerCase()
if (!apply) { console.log(`Dry run. Would invite an emergency Super Administrator at "${email || '(EMERGENCY_SA_EMAIL not set)'}" on behalf of "${by || '(INVITED_BY_EMAIL not set)'}". Add --apply to do it.`); process.exit(0) }
const payload = await getPayload({ config })
try {
  const found = await payload.find({ collection: 'users', where: { email: { equals: by } } as any, depth: 0, limit: 1, overrideAccess: true })
  const actor: any = found.docs[0] ? { ...found.docs[0], collection: 'users' } : null
  if (!actor) { console.log({ status: 'refused', reason: 'INVITED_BY_EMAIL is not a staff account.' }); process.exitCode = 1 } else {
    const res = await inviteEmergencySuperAdmin(payload, actor, { email })
    console.log(res)
    if (res.status === 'refused') process.exitCode = 1
  }
} finally { await payload.destroy() }
