import { randomBytes } from 'node:crypto'
import { closeSync, openSync, writeSync } from 'node:fs'
import path from 'node:path'
import type { Payload } from 'payload'
import { atomic } from '../inventory'

/**
 * Emergency Super Administrator (B03). Idempotent and conservative:
 *  - if the protected emergency account already exists, NOTHING changes (no reset, no reactivation, no duplicate);
 *  - if the email already belongs to any other staff account, refuse (never take over an existing account);
 *  - the credential is random, generated here, written ONCE to a file the owner names (mode 0600, created exclusively so an
 *    existing file is never overwritten) and never printed or logged; only Payload's salted hash is stored;
 *  - the account must replace that credential at first sign-in (mustChangePassword), and it is a protected Super Admin
 *    that cannot be demoted, deactivated or deleted from the CMS. Using it alerts the other Super Admins (Users.ts).
 * The credential file must live outside the repository.
 */
export type EmergencyResult =
  | { status: 'created'; credentialFile: string }
  | { status: 'exists' }
  | { status: 'refused'; reason: string }

const strongSecret = () => { const b = randomBytes(30).toString('base64url'); return `${b.slice(0, 20)}Aa9#${b.slice(20)}` }

export async function provisionEmergencySuperAdmin(payload: Payload, input: { email: string; credentialFile: string; repoRoot?: string }): Promise<EmergencyResult> {
  const email = String(input.email || '').trim().toLowerCase()
  if (!/^\S+@\S+\.\S+$/.test(email)) return { status: 'refused', reason: 'A valid EMERGENCY_SA_EMAIL is required.' }
  const file = path.resolve(input.credentialFile)
  const root = path.resolve(input.repoRoot ?? process.cwd())
  if (file === root || file.startsWith(root + path.sep)) return { status: 'refused', reason: 'The credential file must be outside the project folder.' }

  return atomic(payload, async (req): Promise<EmergencyResult> => {
    const existing = await payload.find({ collection: 'users', req, depth: 0, limit: 1, overrideAccess: true, where: { isEmergency: { equals: true } } as any })
    if (existing.docs.length) return { status: 'exists' }
    const clash = await payload.count({ collection: 'users', req, overrideAccess: true, where: { email: { equals: email } } })
    if (clash.totalDocs) return { status: 'refused', reason: 'That email already belongs to a staff account.' }
    const secret = strongSecret()
    // Exclusive create: fails (and nothing is created) if the file exists. The secret never leaves this function except into that file.
    const fd = openSync(file, 'wx', 0o600)
    try { writeSync(fd, `SATSUKI emergency Super Administrator\nemail: ${email}\ntemporary password: ${secret}\nChange it at first sign-in. Store this file securely, then delete it.\n`) } finally { closeSync(fd) }
    await payload.create({
      collection: 'users', req, depth: 0, overrideAccess: true,
      context: { staffService: true, trustedProvisioning: true, generatedSecret: true },
      data: { email, name: 'Emergency Super Administrator', password: secret, role: 'superAdmin', status: 'active', onboardingState: 'complete', mustChangePassword: true, isEmergency: true,
        roleHistory: [{ role: 'superAdmin', at: new Date().toISOString(), by: 'system', reason: 'Emergency account provisioned' }] } as any,
    })
    return { status: 'created', credentialFile: file }
  })
}
