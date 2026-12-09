// Moves existing staff to the five RBAC roles. Dry run unless both flags are given:
//   npm run rbac:migrate-roles                                   (report only)
//   npm run rbac:migrate-roles -- --apply --backup-verified      (after a verified backup + isolated restore test)
// Local development only until the production rehearsal (V08). Prints no secrets.
import { getPayload } from 'payload'
import config from '../payload.config'
import { applyStaffRoleMigration, planStaffRoleMigration } from '../lib/rbac/migrate'

const apply = process.argv.includes('--apply')
const backupVerified = process.argv.includes('--backup-verified')
const payload = await getPayload({ config })
try {
  const plan = await planStaffRoleMigration(payload)
  console.log(JSON.stringify({ total: plan.total, alreadyMigrated: plan.alreadyMigrated, moves: plan.moves, conflicts: plan.conflicts }, null, 2))
  if (!apply) console.log('Dry run: nothing was changed.')
  else {
    const res = await applyStaffRoleMigration(payload, { backupVerified })
    console.log(res)
    if ('refused' in res) process.exitCode = 1
  }
} finally {
  await payload.destroy()
}
