'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { StaffInviteClient } from './StaffInviteClient'

/** "Invite staff member" button on the Users list; opens the invite form in a popup. Also opens for ?invite=1 (Users → Create New). */
export function InviteStaffButton() {
  const ref = useRef<HTMLDialogElement>(null)
  const router = useRouter()
  const params = useSearchParams()
  const [open, setOpen] = useState(false)
  const [created, setCreated] = useState(false)

  // Only on first load: Payload appends depth/limit to the URL afterwards, which must not reopen a popup the user closed.
  useEffect(() => { if (params.get('invite') === '1') { setOpen(true); router.replace('/admin/collections/users') } }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  const close = () => {
    setOpen(false)
    if (created) { setCreated(false); router.refresh() }
  }

  return (
    <>
      <p className="sat-invite-trigger">
        <button type="button" className="btn btn--style-primary btn--size-small" onClick={() => setOpen(true)}>
          <span style={{ fontWeight: 'bold', fontSize: 18 }}>+ </span><span>Invite staff member</span>
        </button>
      </p>
      <dialog ref={ref} className="sat-invite-dialog" aria-label="Invite staff" onCancel={(e) => { e.preventDefault(); close() }} onClick={(e) => { if (e.target === ref.current) close() }}>
        {open && <StaffInviteClient onClose={close} onDone={() => setCreated(true)} />}
      </dialog>
    </>
  )
}
