import type { OrderView } from '@/lib/orderView'
import type { AccountSettings } from '@/lib/accountText'
import { ContactLink } from './ContactLink'

const date = (d?: string) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

export function OrderProgress({ view, t, contactUrl, contactLabel }: { view: OrderView; t: AccountSettings['tracking']; contactUrl?: string; contactLabel?: string }) {
  const a = view.address
  return (
    <div className="order-page">
      <header className="order-head">
        <h1 className="page-title order-title">{t.title} <span className="order-number">{view.orderNumber}</span></h1>
        <p className="muted">{t.placedOn} {date(view.placedAt)} · <strong>{view.statusLabel}</strong></p>
      </header>

      {view.notice && (
        <div className="order-notice" role="status">
          <p style={{ margin: 0 }}>{view.notice}</p>
          {view.contactPrompt && <ContactLink text={t.cancelledContactText} label={contactLabel || contactUrl || ''} url={contactUrl} />}
        </div>
      )}

      <ol className="steps" aria-label={t.title}>
        {view.steps.map((s) => (
          <li key={s.key} className={`step${s.done ? ' done' : ''}${s.current ? ' current' : ''}`} aria-current={s.current ? 'step' : undefined}>
            <span className="dot" aria-hidden="true" />
            <span className="step-label">{s.label}</span>
            <span className="step-date">{s.done ? date(s.date) : ''}</span>
          </li>
        ))}
      </ol>

      <div className="order-grid">
        <section>
          <h2>{t.itemsTitle}</h2>
          <ul className="order-items">
            {view.items.map((i, n) => (
              <li key={n}>
                <span>
                  {i.title}
                  {i.variant ? <span className="muted"> — {i.variant}</span> : null}
                  <span className="muted"> · {t.quantityLabel} {i.quantity}</span>
                </span>
                <strong>{i.lineTotal}</strong>
              </li>
            ))}
          </ul>
          <p className="order-total"><span>{t.totalLabel}</span><strong>{view.total}</strong></p>
        </section>

        <section>
          <h2>{t.addressTitle}</h2>
          <address>
            {a.name && <>{a.name}<br /></>}
            {a.lines.map((l, n) => <span key={n}>{l}<br /></span>)}
            {a.locality}
            {a.country ? <><br />{a.country}</> : null}
            {a.phone ? <><br />{a.phone}</> : null}
            {a.email ? <><br />{a.email}</> : null}
          </address>
          {view.masked && <p className="muted small">{t.maskedNote}</p>}
        </section>

        <section>
          <h2>{t.courierTitle}</h2>
          {view.courier ? (
            <dl className="courier">
              {view.courier.name && <div><dt>{t.courierName}</dt><dd>{view.courier.name}</dd></div>}
              {view.courier.number && <div><dt>{t.trackingNumber}</dt><dd>{view.courier.number}</dd></div>}
              {view.courier.url && (
                <div><dt /><dd><a href={view.courier.url} target="_blank" rel="noopener noreferrer">{t.trackingLink}</a></dd></div>
              )}
            </dl>
          ) : (
            <p className="muted">{t.noCourierYet}</p>
          )}
        </section>
      </div>

      {contactUrl && !view.contactPrompt && (
        <p className="muted small">
          {t.helpText} <a href={contactUrl} target="_blank" rel="noopener noreferrer">{contactUrl.replace(/^https?:\/\/(www\.)?/, '')}</a>
        </p>
      )}
    </div>
  )
}