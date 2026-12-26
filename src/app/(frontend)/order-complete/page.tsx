import { StoreLink } from '@/components/StoreLink'
import { toCustomerOrderView } from '@/lib/orderView'
import Link from 'next/link'
import type { Metadata } from 'next'
import { getPayloadClient } from '@/lib/payload'
import { getAccountSettings } from '@/lib/accountText'
import { trackPath, createAccountPath, accountOrderPath, hasActiveAccount, siteUrl } from '@/lib/orderLinks'
import { ClearCart } from '@/components/ClearCart'
import { CopyLink } from '@/components/CopyLink'
import { RefreshWhilePending } from '@/components/RefreshWhilePending'
import { ContactLink } from '@/components/ContactLink'
import { BrowserSetupForm } from '@/components/AccountForms'
import { cookies } from 'next/headers'
import { browserSetupOffer } from '@/lib/browserSetup'
import { SETUP_PROOF_COOKIE } from '@/lib/setupProof'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Thank you', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default async function OrderComplete({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { session_id } = await searchParams
  const { confirm: s, tracking, general, setup: setupText } = await getAccountSettings()
  const payload = await getPayloadClient()

  let order: any = null
  if (session_id) {
    const res = await payload.find({ collection: 'orders', where: { stripeSessionId: { equals: session_id } }, limit: 1, depth: 0 })
    order = res.docs[0] || null
  }

  const view = order && toCustomerOrderView(order, tracking, { mask: true })
  if (!view || view.closed || !view.steps[1].done) {
    return (
      <section className="section tx order-complete">
        <h1 className="page-title tx-title">{view?.statusLabel || (session_id ? tracking.statusProcessing : tracking.title)}</h1>
        {session_id && <p role="status">{view?.notice || s.processing}</p>}
        {view?.contactPrompt && <ContactLink text={tracking.cancelledContactText} label={general.contactLabel} url={general.contactUrl} />}
        {session_id && !view?.closed && <RefreshWhilePending />}
        <StoreLink href="/shop" className="link-button">{s.continue}</StoreLink>
      </section>
    )
  }

  // T27. Paid and confirmed. For a shopper who ticked "create an account" the form is offered ONLY to the browser that
  // started the checkout (T30 proof); any other browser is pointed to the email link. Never shown to a guest without the tick.
  const offer = order && !hasActiveAccount(order)
    ? await browserSetupOffer(payload, order, (await cookies()).get(SETUP_PROOF_COOKIE)?.value ?? null)
    : ({ kind: 'none' } as const)

  return (
    <section className="section tx order-complete">
      <ClearCart />
      <h1 className="page-title tx-title">{s.title}</h1>
      <p>{s.body}</p>

      {order && (
        <>
          <p><span className="order-complete__label">{s.orderNumberLabel}:</span> <strong>{order.orderNumber}</strong></p>
          {hasActiveAccount(order) ? (
            <Link prefetch={false} className="btn btn-tx" href={accountOrderPath(order.orderNumber)}>{s.viewOrder}</Link>
          ) : (
            <>
              <p>{s.linkIntro}</p>
              <CopyLink
                url={siteUrl() + trackPath(order)}
                copy={s.copy}
                copied={s.copied}
                share={s.share}
                shareText={`${s.orderNumberLabel} ${order.orderNumber}`}
              />
              {offer.kind === 'none' ? (
                <div className="order-complete__card">
                  <h2>{s.accountTitle}</h2>
                  <p>{s.accountText}</p>
                  <Link prefetch={false} className="btn-outline btn-tx" href={createAccountPath(order)}>{s.accountButton}</Link>
                </div>
              ) : (
                <div className="order-complete__card">
                  {offer.kind === 'form' && (
                    <>
                      <h2>{setupText.title}</h2>
                      <BrowserSetupForm t={setupText} token={offer.token} />
                    </>
                  )}
                  {offer.kind === 'email' && (
                    <>
                      <h2>{setupText.title}</h2>
                      <p>{s.setupEmailSent.replace('{email}', view.email)}</p>
                      <p className="order-complete__fallback">{s.setupFallback}</p>
                      <ContactLink label={general.contactLabel} url={general.contactUrl} />
                    </>
                  )}
                  {offer.kind === 'pending' && (
                    <>
                      <p role="status">{s.processing}</p>
                      <RefreshWhilePending />
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </>
      )}

      <StoreLink href="/shop" className="link-button">{s.continue}</StoreLink>
    </section>
  )
}