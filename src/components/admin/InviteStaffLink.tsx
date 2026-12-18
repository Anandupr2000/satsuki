import { can } from '../../lib/rbac/engine'

export function InviteStaffLink(props: any) {
  const user = props.user ?? props.initPageResult?.req?.user
  if (!can(user, 'staff.manage')) return null
  return <p style={{ margin: '0 16px 0 var(--gutter-h)' }}>
    <a href="/admin/staff-invite" className="btn btn--style-primary btn--size-small" style={{padding:"0.35rem 1rem"}}>
    <span style={{fontWeight:"bold", fontSize:"18px"}}>+ </span> 
    <span>Invite staff member</span> 
    </a></p>
}
