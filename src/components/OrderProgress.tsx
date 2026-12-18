import type { OrderView } from '@/lib/orderView'
import type { AccountSettings } from '@/lib/accountText'
import { ContactLink } from './ContactLink'
import { cn } from '@/lib/ui'

const date = (d?: string) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

export function OrderProgress({ view, t, contactUrl, contactLabel, plain = false }: { view: OrderView; t: AccountSettings['tracking']; contactUrl?: string; contactLabel?: string; /** True inside the transactional (plain) page style. */ plain?: boolean }) {
  const a = view.address
  return (
    <div className={cn('order-progress', plain && 'order-progress--plain')}>
      <header>
        <h1 className="page-title order-progress__title">{t.title} <span className="order-progress__number">{view.orderNumber}</span></h1>
        <p className="order-progress__muted">{t.placedOn} {date(view.placedAt)} · <strong>{view.statusLabel}</strong></p>
      </header>

      {view.notice && (
        <div className="order-notice order-progress__notice" role="status">
          <p className="order-progress__notice-text">{view.notice}</p>
          {view.contactPrompt && <ContactLink text={t.cancelledContactText} label={contactLabel || contactUrl || ''} url={contactUrl} />}
        </div>
      )}

      <ol className="order-progress__steps" aria-label={t.title}>
        {view.steps.map((s) => (
          <li key={s.key} className={cn('order-progress__step', s.done && 'is-done')} aria-current={s.current ? 'step' : undefined}>
            <span className={cn('order-progress__dot', s.done && 'is-done', s.current && 'is-current')} aria-hidden="true" />
            <span className="order-progress__step-label">{s.label}</span>
            <span className="order-progress__step-date">{s.done ? date(s.date) : ''}</span>
          </li>
        ))}
      </ol>

      <div className="order-progress__columns">
        <section>
          <h2 className="order-progress__heading">{t.itemsTitle}</h2>
          <ul className="order-progress__items">
            {view.items.map((i, n) => (
              <li key={n} className="order-progress__item">
                <span>
                  {i.title}
                  {i.variant ? <span className="order-progress__muted"> — {i.variant}</span> : null}
                  <span className="order-progress__muted"> · {t.quantityLabel} {i.quantity}</span>
                </span>
                <strong>{i.lineTotal}</strong>
              </li>
            ))}
          </ul>
          <p className="order-progress__total"><span>{t.totalLabel}</span><strong>{view.total}</strong></p>
        </section>

        <section>
          <h2 className="order-progress__heading">{t.addressTitle}</h2>
          <address className="order-progress__address">
            {a.name && <>{a.name}<br /></>}
            {a.lines.map((l, n) => <span key={n}>{l}<br /></span>)}
            {a.locality}
            {a.country ? <><br />{a.country}</> : null}
            {a.phone ? <><br />{a.phone}</> : null}
            {a.email ? <><br />{a.email}</> : null}
          </address>
          {view.masked && <p className="order-progress__note">{t.maskedNote}</p>}
        </section>

        <section>
          <h2 className="order-progress__heading">{t.courierTitle}</h2>
          {view.courier ? (
            <dl className="order-progress__courier">
              {view.courier.name && <div><dt>{t.courierName}</dt><dd>{view.courier.name}</dd></div>}
              {view.courier.number && <div><dt>{t.trackingNumber}</dt><dd>{view.courier.number}</dd></div>}
              {view.courier.url && (
                <div><dt /><dd><a href={view.courier.url} target="_blank" rel="noopener noreferrer">{t.trackingLink}</a></dd></div>
              )}
            </dl>
          ) : (
            <p className="order-progress__muted">{t.noCourierYet}</p>
          )}
        </section>
      </div>

      {contactUrl && !view.contactPrompt && (
        <p className="order-progress__note">
          {t.helpText} <a href={contactUrl} target="_blank" rel="noopener noreferrer">{contactUrl.replace(/^https?:\/\/(www\.)?/, '')}</a>
        </p>
      )}
    </div>
  )
}