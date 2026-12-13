import type { Payload, User } from 'payload'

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
  const on = !!pay?.paymentsEnabled

  return (
    <section className="sat-kpis" aria-label="Key metrics">
      <Card label="Published products" value={products?.totalDocs ?? '–'} hint={stock != null ? `${stock} in stock` : ''} />
      <Card label="Media library" value={media?.totalDocs ?? '–'} hint={media ? `${media.totalDocs - qr} photos · ${qr} QR` : ''} />
      <Card label="Pending orders" value={pending?.totalDocs ?? '–'} hint="Awaiting dispatch" />
      <Card label="Payment gateway" value={pay ? (pay.activeOnlineProvider || 'UPI QR') : '–'} text hint={pay ? (on ? 'Active' : 'Off') : ''} tone={pay ? (on ? 'ok' : 'warn') : undefined} />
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
