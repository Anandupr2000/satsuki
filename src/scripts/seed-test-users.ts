// DEV ONLY. Creates one test account per role for manual testing. Idempotent (skips existing emails, adds records only).
// Refuses to run against PostgreSQL or when NODE_ENV=production. Run: npx payload run src/scripts/seed-test-users.ts
// All accounts share the dev-only password below; it must never be used anywhere real.
import { getPayload } from 'payload'
import config from '../payload.config'

const uri = process.env.DATABASE_URI || ''
if (process.env.NODE_ENV === 'production' || /^postgres(ql)?:/i.test(uri)) { console.error('Refusing: dev SQLite only.'); process.exit(1) }

const PASSWORD = 'Satsuki-Test#2026-Dev'
const STAFF = [
  ['test.superadmin@satsuki.test', 'superAdmin', 'Test Super Admin'],
  ['test.store@satsuki.test', 'storeManager', 'Test Store Manager'],
  ['test.finance@satsuki.test', 'financeManager', 'Test Finance Manager'],
  ['test.orders@satsuki.test', 'orderManager', 'Test Order Manager'],
  ['test.content@satsuki.test', 'contentManager', 'Test Content Manager'],
] as const

const payload = await getPayload({ config })
const out: string[] = []
for (const [email, role, name] of STAFF) {
  const have = await payload.find({ collection: 'users', where: { email: { equals: email } } as any, limit: 1, depth: 0, overrideAccess: true })
  if (have.docs[0]) { out.push(`exists   ${role.padEnd(15)} ${email}`); continue }
  await payload.create({ collection: 'users', overrideAccess: true, context: { staffService: true, generatedSecret: true }, data: { email, password: PASSWORD, role, name } as any })
  out.push(`created  ${role.padEnd(15)} ${email}`)
}
const cEmail = 'test.customer@satsuki.test'
const c = await payload.find({ collection: 'customers', where: { email: { equals: cEmail } } as any, limit: 1, depth: 0, overrideAccess: true })
if (c.docs[0]) out.push(`exists   customer        ${cEmail}`)
else { await payload.create({ collection: 'customers', overrideAccess: true, data: { email: cEmail, password: PASSWORD, name: 'Test Customer', emailVerified: true, passwordSet: true } as any }); out.push(`created  customer        ${cEmail}`) }
console.log(out.join('\n'))
process.exit(0)
