'use client'
import Link from 'next/link'
import { useActionState } from 'react'
import { useFormStatus } from 'react-dom'
import {
  forgotAction,
  loginAction,
  logoutAction,
  registerAction,
  resendVerificationAction,
  resetAction,
  browserSetupAction,
  setupPasswordAction,
  type FormState,
} from '@/app/actions/account'
import type { AccountSettings } from '@/lib/accountText'
import { cn } from '@/lib/ui'

function Submit({ label, busy }: { label: string; busy: string }) {
  const { pending } = useFormStatus()
  return (
    <button className="btn btn-block" disabled={pending}>
      {pending ? busy : label}
    </button>
  )
}

function Msg({ state }: { state: FormState }) {
  return (
    <p role="status" className={cn('auth-status', state?.ok ? 'text-ok' : 'text-error')}>
      {state?.message ?? ''}
    </p>
  )
}

const Field = ({ id, label, ...rest }: { id: string; label: string } & React.InputHTMLAttributes<HTMLInputElement>) => (
  <div className="field">
    <label htmlFor={id} className="field-label">{label}</label>
    <input id={id} name={id} className="field-input" {...rest} />
  </div>
)

export function LoginForm({ t, next, order, token }: { t: AccountSettings['login']; next?: string; order?: string; token?: string }) {
  const [state, action] = useActionState<FormState, FormData>(loginAction, null)
  const qs = next ? `?next=${encodeURIComponent(next)}` : ''
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="next" value={next || ''} />
      <input type="hidden" name="order" value={order || ''} />
      <input type="hidden" name="t" value={token || ''} />
      <Field id="email" type="email" label={t.emailLabel} required autoComplete="email" defaultValue={state?.email} />
      <Field id="password" type="password" label={t.passwordLabel} required autoComplete="current-password" />
      <Msg state={state} />
      <Submit label={t.button} busy={t.busy} />
      <p className="auth-links">
        <Link prefetch={false} href="/account/forgot-password">{t.forgotLink}</Link>
      </p>
      <p className="auth-links">
        {t.registerPrompt} <Link prefetch={false} href={`/account/register${qs}`}>{t.registerLink}</Link>
      </p>
    </form>
  )
}

export function RegisterForm({
  t,
  loginLabels,
  prefill,
  order,
  token,
}: {
  t: AccountSettings['register']
  loginLabels: AccountSettings['login']
  prefill?: { name?: string; email?: string; orderNumber?: string }
  order?: string
  token?: string
}) {
  const [state, action] = useActionState<FormState, FormData>(registerAction, null)
  const loginHref = order && token ? `/account/login?order=${encodeURIComponent(order)}&t=${encodeURIComponent(token)}` : '/account/login'
  return (
    <form action={action} className="auth-form">
      {prefill?.orderNumber && <p className="muted-text">{t.fromOrderIntro.replace('{orderNumber}', prefill.orderNumber)}</p>}
      <input type="hidden" name="order" value={order || ''} />
      <input type="hidden" name="t" value={token || ''} />
      <Field id="name" label={t.nameLabel} required autoComplete="name" defaultValue={prefill?.name} />
      <Field
        id="email"
        type="email"
        label={t.emailLabel}
        required
        autoComplete="email"
        defaultValue={prefill?.email || state?.email}
        readOnly={Boolean(prefill?.email)}
      />
      <Field id="phone" type="tel" label={t.phoneLabel} autoComplete="tel" />
      <Field id="password" type="password" label={t.passwordLabel} required minLength={8} autoComplete="new-password" />
      <p className="auth-hint">{t.passwordHint}</p>
      <Msg state={state} />
      {state?.exists && <p className="auth-links"><Link prefetch={false} href={loginHref}>{loginLabels.button}</Link></p>}
      <Submit label={t.button} busy={t.busy} />
      <p className="auth-links">
        {t.loginPrompt} <Link prefetch={false} href={loginHref}>{t.loginLink}</Link>
      </p>
    </form>
  )
}

export function ForgotForm({ t }: { t: AccountSettings['forgot'] }) {
  const [state, action] = useActionState<FormState, FormData>(forgotAction, null)
  return (
    <form action={action} className="auth-form">
      <p className="muted-text">{t.intro}</p>
      <Field id="email" type="email" label={t.emailLabel} required autoComplete="email" />
      <Msg state={state} />
      <Submit label={t.button} busy={t.busy} />
      <p className="auth-links"><Link prefetch={false} href="/account/login">{t.backToLogin}</Link></p>
    </form>
  )
}

export function ResetForm({ t, token }: { t: AccountSettings['reset']; token: string }) {
  const [state, action] = useActionState<FormState, FormData>(resetAction, null)
  return (
    <form action={action} className="auth-form">
      <input type="hidden" name="token" value={token} />
      <Field id="password" type="password" label={t.passwordLabel} required minLength={8} autoComplete="new-password" />
      <p className="auth-hint">{t.passwordHint}</p>
      <Msg state={state} />
      {state?.message === t.invalidLink && <p className="auth-links"><Link prefetch={false} href="/account/forgot-password">{t.requestNew}</Link></p>}
      <Submit label={t.button} busy={t.busy} />
    </form>
  )
}

export function SetupForm({ t, token }: { t: AccountSettings['setup']; token: string }) {
  const [state, action] = useActionState<FormState, FormData>(setupPasswordAction, null)
  return (
    <form action={action} className="auth-form">
      <p className="muted-text">{t.intro}</p>
      <input type="hidden" name="token" value={token} />
      <Field id="password" type="password" label={t.passwordLabel} required minLength={12} maxLength={256} autoComplete="new-password" />
      <Field id="confirm" type="password" label={t.confirmLabel} required minLength={12} maxLength={256} autoComplete="new-password" />
      <p className="auth-hint">{t.passwordHint}</p>
      <Msg state={state} />
      {state?.message === t.invalidLink && <p className="auth-links"><Link prefetch={false} href="/account/login">{t.loginLink}</Link></p>}
      <Submit label={t.button} busy={t.busy} />
    </form>
  )
}

/** T27. The inline "choose your password" form on the thank-you page. Same texts as the emailed-link page. */
export function BrowserSetupForm({ t, token }: { t: AccountSettings['setup']; token: string }) {
  const [state, action] = useActionState<FormState, FormData>(browserSetupAction, null)
  if (state?.ok) {
    return (
      <div>
        <p role="status">{state.message}</p>
        <p className="auth-links"><Link prefetch={false} href="/account/login">{t.loginLink}</Link></p>
      </div>
    )
  }
  return (
    <form action={action} className="auth-form">
      <p className="muted-text">{t.intro}</p>
      <input type="hidden" name="token" value={token} />
      <Field id="password" type="password" label={t.passwordLabel} required minLength={12} maxLength={256} autoComplete="new-password" />
      <Field id="confirm" type="password" label={t.confirmLabel} required minLength={12} maxLength={256} autoComplete="new-password" />
      <p className="auth-hint">{t.passwordHint}</p>
      <Msg state={state} />
      {state?.message === t.invalidLink && <p className="auth-links"><Link prefetch={false} href="/account/login">{t.loginLink}</Link></p>}
      <Submit label={t.button} busy={t.busy} />
    </form>
  )
}

export function LogoutButton({ label }: { label: string }) {
  return (
    <form action={logoutAction}>
      <button className="btn-outline" type="submit">{label}</button>
    </form>
  )
}

export function ResendVerification({ label }: { label: string }) {
  const [state, action] = useActionState<FormState, FormData>(resendVerificationAction as any, null)
  return (
    <form action={action} className="auth-inline-form">
      <button className="link-button" type="submit">{label}</button>
      <Msg state={state} />
    </form>
  )
}