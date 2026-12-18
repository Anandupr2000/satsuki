import { can } from '../../lib/rbac/engine'
import { MyApprovalsClient } from './MyApprovalsClient'

// B08: server-rendered shell. Which tabs exist depends on permission; every action is checked again by the endpoint and service.
export async function MyApprovals(props: any) {
  const user = props.user ?? props.initPageResult?.req?.user
  if (!user || user.collection !== 'users') return <div style={{ padding: 24 }}><h1>My Approvals</h1><p>Sign in to continue.</p></div>
  return (
    <div style={{ padding: 24, maxWidth: 820 }}>
      <h1>My Approvals</h1>
      <MyApprovalsClient canReview={can(user, 'staff.manage')} />
    </div>
  )
}
