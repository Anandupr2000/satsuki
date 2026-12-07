'use client'
import Link from 'next/link'
import { useCart } from './CartProvider'
import { useSite } from './SiteProvider'
import { SmartLink } from './SmartLink'
import { usePathname } from 'next/navigation'

export function Header({ accountLabel = 'Account' }: { accountLabel?: string }) {
  const { count } = useCart()
  const { header, logoUrl, logoAlt, brandName } = useSite()

  return (
    <header className="header">
      <Link href="/" aria-label={`${brandName} home`}>
        <img src={logoUrl} alt={logoAlt} className="logo" />
      </Link>
      <nav aria-label="Main">
        {header.navLinks.map((l, i) => (
          <SmartLink key={i} href={l.url} newTab={l.newTab} className="nav-link">{l.label}</SmartLink>
        ))}
        <Link href="/account" className="nav-link">{accountLabel}</Link>
        <Link href="/cart" className="nav-link">
          {header.bagLabel}{count > 0 && <span className="bag-count">{count}</span>}
        </Link>
        {header.showButton && (
          <SmartLink href={header.buttonUrl} newTab={header.buttonNewTab} className="btn-outline">
            {header.buttonLabel}
          </SmartLink>
        )}
      </nav>
    </header>
  )
}