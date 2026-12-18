import { can } from '../../lib/rbac/engine'

export function InviteStaffLink(props: any) {
  const user = props.user ?? props.initPageResult?.req?.user
  if (!can(user, 'staff.manage')) return null
  return <p style={{ margin: '0 0 16px' }}><a href="/admin/staff-invite" className="btn btn--style-primary btn--size-small">Invite staff member</a></p>
}
