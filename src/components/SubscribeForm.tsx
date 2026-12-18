'use client'
import { useActionState } from 'react'
import { useFormStatus } from 'react-dom'
import { subscribe, type SubscribeState } from '@/app/actions/Subscribe'
import { useSite } from './SiteProvider'

function JoinButton({ label }: { label: string }) {
  const { pending } = useFormStatus()
  const { text } = useSite()
  return (
    <button className="btn subscribe-form__button" disabled={pending}>
      {pending ? text.subscribeJoining : label}
    </button>
  )
}

export function SubscribeForm({ placeholder, buttonLabel }: { placeholder: string; buttonLabel: string }) {
  const [state, formAction] = useActionState<SubscribeState, FormData>(subscribe, null)

  return (
    <form className="subscribe-form" action={formAction}>
      <label htmlFor="email" className="subscribe-form__label">Email address</label>
      <input className="subscribe-form__input" id="email" name="email" type="email" required placeholder={placeholder} defaultValue={state?.ok ? '' : state?.email} />
      <JoinButton label={buttonLabel} />
      <p role="status" className={`subscribe-form__status ${state?.ok ? 'is-ok' : 'is-error'}`}>{state?.message ?? ''}</p>
    </form>
  )
}