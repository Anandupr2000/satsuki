'use client'
import { StoreLink } from '@/components/StoreLink'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useCart } from './CartProvider'
import { useSite } from './SiteProvider'
import { SmartLink } from './SmartLink'

// Styles live in styles/components/_layout.scss (.site-header*, .site-nav-link*). The "header" class is kept as a hook for the reduced-motion rule in _base.scss.
const NAV_LINK_DESKTOP = 'site-nav-link site-nav-link--desktop'
const NAV_LINK_MOBILE = 'site-nav-link site-nav-link--mobile'
const OUTLINE_BTN_DESKTOP = 'site-header__cta site-header__cta--desktop'
const OUTLINE_BTN_MOBILE = 'site-header__cta site-header__cta--mobile'

export function Header({ accountLabel = 'Account' }: { accountLabel?: string }) {
  const { count } = useCart()
  const { header, logoUrl, logoAlt, logoWidth, logoHeight, brandName } = useSite()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuToggleRef = useRef<HTMLButtonElement>(null)
  const mobileNavRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!menuOpen) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const focusFirstLink = window.requestAnimationFrame(() => {
      mobileNavRef.current?.querySelector<HTMLElement>('a, button')?.focus()
    })

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        menuToggleRef.current?.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      window.cancelAnimationFrame(focusFirstLink)
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [menuOpen])

  const closeMenu = () => setMenuOpen(false)

  const links = (mobile = false) => (
    <>
       {header.navLinks.map((item, index) => (
        <SmartLink
          key={index}
          href={item.url}
          newTab={item.newTab}
          className={mobile ? NAV_LINK_MOBILE : NAV_LINK_DESKTOP}
          onClick={mobile ? closeMenu : undefined}
        >
          {item.label}
        </SmartLink>
      ))}
      <Link prefetch={false} href="/cart" className={mobile ? `${NAV_LINK_MOBILE} site-nav-link--bag` : NAV_LINK_DESKTOP}
        onClick={mobile ? closeMenu : undefined}
      >
        {header.bagLabel}
        {count > 0 && <span className="site-header__count">{count}</span>}
      </Link>
      <Link prefetch={false} href="/account" className={mobile ? NAV_LINK_MOBILE : NAV_LINK_DESKTOP} onClick={mobile ? closeMenu : undefined}>
        {accountLabel}
      </Link>


      {header.showButton && (
        <SmartLink
        href={header.buttonUrl}
        newTab={header.buttonNewTab}
        className={mobile ? OUTLINE_BTN_MOBILE : OUTLINE_BTN_DESKTOP}
        onClick={mobile ? closeMenu : undefined}
        >
          {header.buttonLabel}
        </SmartLink>
      )}  
    </>
  )

  return (
    <header className="header site-header">
      <StoreLink href="/" aria-label={`${brandName} home`} onClick={closeMenu}>
        <img src={logoUrl} alt={logoAlt} {...(logoWidth && logoHeight ? { width: logoWidth, height: logoHeight } : {})} className="site-header__logo" />
      </StoreLink>

      <nav className="site-header__nav" aria-label="Main navigation">
        {links()}
        {/* <Link prefetch={false} href="/cart" className="nav-link">
          {header.bagLabel}<span className="bag-count">{count}</span>
        </Link> */}
      </nav>

      
      <div className="site-header__actions">
      {header.showButton && (
        <SmartLink
          href={header.buttonUrl}
          newTab={header.buttonNewTab}
          className="site-header__social"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="site-header__social-icon">
            <rect
              x="3"
              y="3"
              width="18"
              height="18"
              rx="5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <circle
              cx="12"
              cy="12"
              r="4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            />
            <circle cx="17.5" cy="6.8" r="1" fill="currentColor" />
          </svg>
          <span className="site-header__social-label">Instagram</span>
        </SmartLink>
      )}

      {/* <Link
        href="/cart"
        className="bag-icon-link"
        aria-label={`Shopping bag, ${count} items`}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 8h14l1 13H4L5 8Z M9 9V6a3 3 0 0 1 6 0v3" />
        </svg>
        {count > 0 && <span className="bag-count">{count}</span>}
      </Link> */}

      <button ref={menuToggleRef} type="button"
        className="site-header__toggle" aria-label={menuOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={menuOpen} aria-controls="mobile-navigation"
        onClick={() => setMenuOpen((open) => !open)}
      >
        <span className={`site-header__bar site-header__bar--top${menuOpen ? ' is-on' : ''}`} />
        <span className={`site-header__bar site-header__bar--middle${menuOpen ? ' is-on' : ''}`} />
        <span className={`site-header__bar site-header__bar--bottom${menuOpen ? ' is-on' : ''}`} />
      </button>
      </div>

      <div
        className={`site-header__drawer${menuOpen ? ' is-open' : ''}`}
        aria-hidden={!menuOpen}
        inert={!menuOpen}
      >
        <button
          type="button"
          className={`site-header__backdrop${menuOpen ? ' is-open' : ''}`}
          aria-label="Close navigation menu"
          tabIndex={-1}
          onClick={closeMenu}
        />

        <nav
          id="mobile-navigation"
          ref={mobileNavRef}
          className={`site-header__panel${menuOpen ? ' is-open' : ''}`}
          aria-label="Mobile navigation"
        >
        {links(true)}
        </nav>
      </div>
    </header>
  )
}