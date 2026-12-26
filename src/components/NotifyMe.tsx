'use client'
import { useActionState } from 'react'
import { useFormStatus } from 'react-dom'
import { notifyMe, type RestockState } from '@/app/actions/Restock'
import { useSite } from './SiteProvider'

function Button() {
  const { pending } = useFormStatus()
  const { text } = useSite()
  return <button className="btn" disabled={pending}>{pending ? text.notifySaving : text.notifyButton}</button>
}

/** Shown under a sold-out colour on the product page. */
export function NotifyMe({ productId, variantId }: { productId: number; variantId: string }) {
  const [state, action] = useActionState<RestockState, FormData>(notifyMe, null)

  const { text } = useSite()

  if (state?.ok) return <p role="status" className="notify-me__status">{state.message}</p>

  return (
    <form className="notify-me" action={action}>
      <input type="hidden" name="productId" value={productId} />
      <input type="hidden" name="variantId" value={variantId} />
      <label htmlFor="notify-email" className="notify-me__label">{text.notifyLabel}</label>
      <div className="notify-me__row">
        <input className="notify-me__input" id="notify-email" name="email" type="email" required maxLength={254} autoComplete="email" placeholder={text.notifyPlaceholder} defaultValue={state?.email} />
        <Button />
      </div>
      <p role="status" className="notify-me__status">{state?.message ?? ''}</p>
    </form>
  )
}
