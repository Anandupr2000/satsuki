import { can } from '../../lib/rbac/engine'
import { InviteStaffButton } from './InviteStaffButton'

// Server-side permission check; the invite endpoint and createStaff check again.
export function InviteStaffLink(props: any) {
  const user = props.user ?? props.initPageResult?.req?.user
  if (!can(user, 'staff.manage') || !can(user, 'staff.role.assign')) return null
  return <InviteStaffButton />
}
