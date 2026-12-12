// Creates the protected emergency Super Administrator once. Dry run unless --apply is given:
//   EMERGENCY_SA_EMAIL=you@example.org npm run rbac:provision-emergency -- --credential-file=/secure/path/emergency.txt --apply
// The password goes only into that file (outside the project, created once, never overwritten) and is never printed.
import { getPayload } from 'payload'
import config from '../payload.config'
import { provisionEmergencySuperAdmin } from '../lib/rbac/emergency'

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=')
const apply = process.argv.includes('--apply')
const email = process.env.EMERGENCY_SA_EMAIL || ''
const file = arg('credential-file') || ''
if (!apply) { console.log(`Dry run. Would provision an emergency Super Administrator for "${email || '(EMERGENCY_SA_EMAIL not set)'}" and write the credential to "${file || '(--credential-file not set)'}". Add --apply to do it.`); process.exit(0) }
const payload = await getPayload({ config })
try {
  const res = await provisionEmergencySuperAdmin(payload, { email, credentialFile: file })
  console.log(res)
  if (res.status === 'refused') process.exitCode = 1
} finally {
  await payload.destroy()
}
