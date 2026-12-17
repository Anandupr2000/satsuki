import type { Payload, User } from 'payload'
import { summarizeCheckout } from '@/lib/payments/model'
import { loadState } from '@/lib/payments/server'

type Props = { payload: Payload; user?: User | null }

export async function DashboardKpis({ payload, user }: Props) {
  const opts = { depth: 0, overrideAccess: false, user } as const
  const safe = async <T,>(fn: () => Promise<T>, fallback: T) => { try { return await fn() } catch { return fallback } }

  const [products, media, pending, pay] = await Promise.all([
    safe(() => payload.find({ collection: 'products', where: { status: { equals: 'published' } }, limit: 200, pagination: false, ...opts }), null),
    safe(() => payload.find({ collection: 'media', limit: 200, pagination: false, ...opts }), null),
    safe(() => payload.count({ collection: 'orders', where: { status: { in: ['paid', 'packed'] } }, ...opts }), null),
    safe(() => payload.findGlobal({ slug: 'payment-settings', ...opts }) as Promise<any>, null),
  ])

  const stock = products?.docs.reduce((n: number, p: any) => {
    const variants = Array.isArray(p.variants) && p.variants.length ? p.variants : null
    return n + (variants ? variants.reduce((s: number, v: any) => s + (v.stock || 0), 0) : p.stock || 0)
  }, 0)
  const qr = media?.docs.filter((m: any) => /qr/i.test(`${m.filename} ${m.alt}`)).length ?? 0
  // The methods shoppers can really use (ready AND shown), not the saved gateway choice. Only read for staff who can read payment settings.
  const state = pay ? await safe(() => loadState(payload), null) : null
  const summary = state ? summarizeCheckout(state.availability) : null

  return (
    <section className="sat-kpis" aria-label="Key metrics">
      <Card label="Published products" value={products?.totalDocs ?? '–'} hint={stock != null ? `${stock} in stock` : ''} />
      <Card label="Media library" value={media?.totalDocs ?? '–'} hint={media ? `${media.totalDocs - qr} photos · ${qr} QR` : ''} />
      <Card label="Pending orders" value={pending?.totalDocs ?? '–'} hint="Awaiting dispatch" />
      <Card label="Live payment methods" value={summary ? (summary.state === 'live' ? summary.labels.join(' · ') : summary.state === 'off' ? 'Payments off' : 'None live') : '–'} text hint={summary ? (summary.state === 'live' ? 'Active' : summary.state === 'off' ? 'Off' : 'Check settings') : ''} tone={summary ? (summary.state === 'live' ? 'ok' : 'warn') : undefined} />
    </section>
  )
}

function Card({ label, value, hint, text, tone }: { label: string; value: React.ReactNode; hint?: string; text?: boolean; tone?: 'ok' | 'warn' }) {
  return (
    <article className="sat-kpi">
      <span className="sat-kpi__label">{label}</span>
      <div className="sat-kpi__row">
        <span className={`sat-kpi__value${text ? ' sat-kpi__value--text' : ''}`}>{value}</span>
        {hint ? <span className={`sat-kpi__hint${tone ? ` sat-kpi__hint--${tone}` : ''}`}>{hint}</span> : null}
      </div>
    </article>
  )
}
