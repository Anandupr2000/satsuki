import { CartView } from '@/components/CartView'
import { getSite } from '@/lib/site'
import { getCustomer } from '@/lib/customer'

export const dynamic = 'force-dynamic'

export async function generateMetadata() {
  const site = await getSite()
  return { title: `${site.text.cartTitle} — ${site.brandName}` }
}

export default async function CartPage() {
  const site = await getSite()
  // Only a yes/no goes to the browser. getCustomer() ignores staff sessions, so staff see the bag as a guest would.
  // If the lookup fails the shopper is treated as signed out; the checkout route still decides for itself.
  let isSignedIn = false
  try {
    isSignedIn = Boolean(await getCustomer())
  } catch {}
  return (
    <section className="section tx">
      <h1 className="page-title tx-title">{site.text.cartTitle}</h1>
      <CartView isSignedIn={isSignedIn} />
    </section>
  )
}