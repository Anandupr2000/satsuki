import { can } from '../../lib/rbac/engine'
import { EmergencyInviteButton } from './EmergencyInviteButton'

// Server-side check for showing the button; the endpoint and inviteEmergencySuperAdmin check again.
// Hidden once an emergency account exists (only one is allowed).
export async function EmergencyInviteLink(props: any) {
  const user = props.user ?? props.initPageResult?.req?.user
  if (!can(user, 'staff.manage') || !can(user, 'staff.role.assign')) return null
  const payload = props.payload ?? props.initPageResult?.req?.payload
  if (payload) {
    const found = await payload.count({ collection: 'users', overrideAccess: true, where: { isEmergency: { equals: true } } as any })
    if (found.totalDocs > 0) return null
  }
  return <EmergencyInviteButton />
}
