import React from 'react'
import { EmergencyInviteLink } from './EmergencyInviteLink'
import { InviteStaffLink } from './InviteStaffLink'

// Payload passes `user`, `payload` and `initPageResult` only to the component registered in `beforeList`.
// The links below do their permission check from those props, so they must be forwarded.
export const UserActions = (props: any) => {
  return (
    <div className='flex flex-row gap-x-4 items-center justify-between' style={{margin:'0 var(--gutter-h)'}}>
      <EmergencyInviteLink {...props} />
      <InviteStaffLink {...props} />
    </div>
  )
}
