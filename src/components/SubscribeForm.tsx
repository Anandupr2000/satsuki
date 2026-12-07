'use client'
import { useActionState } from 'react'
import { useFormStatus } from 'react-dom'
import { subscribe, type SubscribeState } from '@/app/actions/Subscribe'
import { useSite } from './SiteProvider'

function JoinButton({ label }: { label: string }) {
  const { pending } = useFormStatus()
  const { text } = useSite()
  return (
    <button className="btn" disabled={pending}>
      {pending ? text.subscribeJoining : label}
    </button>
  )
}

export function SubscribeForm({ placeholder, buttonLabel }: { placeholder: string; buttonLabel: string }) {
  const [state, formAction] = useActionState<SubscribeState, FormData>(subscribe, null)

  return (
    <form className="subscribe" action={formAction}>
      <label htmlFor="email" className="sr">Email address</label>
      <input id="email" name="email" type="email" required placeholder={placeholder} defaultValue={state?.ok ? '' : state?.email} />
      <JoinButton label={buttonLabel} />
      <p role="status" className={state?.ok ? 'ok' : 'err'}>{state?.message ?? ''}</p>
    </form>
  )
}