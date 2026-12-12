import { CartView } from '@/components/CartView'
import { getSite } from '@/lib/site'

export const dynamic = 'force-dynamic'

export async function generateMetadata() {
  const site = await getSite()
  return { title: `${site.text.cartTitle} — ${site.brandName}` }
}

export default async function CartPage() {
  const site = await getSite()
  return (
    <section className="section tx">
      <h1 className="page-title">{site.text.cartTitle}</h1>
      <CartView />
    </section>
  )
}