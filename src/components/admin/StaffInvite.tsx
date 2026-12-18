import { can } from '../../lib/rbac/engine'
import { StaffInviteClient } from './StaffInviteClient'

// B07: server-rendered permission check; the endpoint and createStaff check again.
export async function StaffInvite(props: any) {
  const user = props.user ?? props.initPageResult?.req?.user
  if (!can(user, 'staff.manage') || !can(user, 'staff.role.assign')) return <div style={{ padding: 24 }}><h1>Invite staff</h1><p>You do not have permission to invite staff.</p></div>
  return (
    <div style={{ padding: 24, maxWidth: 560 }}>
      <h1>Invite staff</h1>
      <p>New staff accounts are created here only. The person chooses their own password from the invitation email (valid 24 hours, single use).</p>
      <StaffInviteClient />
    </div>
  )
}
