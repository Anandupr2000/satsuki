'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useCart } from './CartProvider'
import { useSite } from './SiteProvider'
import { SmartLink } from './SmartLink'

export function Header({ accountLabel = 'Account' }: { accountLabel?: string }) {
  const { count } = useCart()
  const { header, logoUrl, logoAlt, brandName } = useSite()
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
          className="nav-link"
          onClick={mobile ? closeMenu : undefined}
        >
          {item.label}
        </SmartLink>
      ))}
      <Link href="/cart" className={`nav-link ${mobile ? 'mobile-bag-link' : 'desktop-bag-link'}`}
        onClick={mobile ? closeMenu : undefined}
      >
        {header.bagLabel}
        {count > 0 && <span className="bag-count">{count}</span>}
      </Link>
      <Link href="/account" className="nav-link" onClick={mobile ? closeMenu : undefined}>
        {accountLabel}
      </Link>


      {header.showButton && (
        <SmartLink
        href={header.buttonUrl}
        newTab={header.buttonNewTab}
        className="btn-outline instagram-text-link"
        onClick={mobile ? closeMenu : undefined}
        >
          {header.buttonLabel}
        </SmartLink>
      )}  
    </>
  )

  return (
    <header className="header">
      <Link href="/" aria-label={`${brandName} home`} onClick={closeMenu}>
        <img src={logoUrl} alt={logoAlt} className="logo" />
      </Link>

      <nav className="desktop-nav" aria-label="Main navigation">
        {links()}
        {/* <Link href="/cart" className="nav-link">
          {header.bagLabel}<span className="bag-count">{count}</span>
        </Link> */}
      </nav>

      
      <div className="mobile-actions">
      {header.showButton && (
        <SmartLink
          href={header.buttonUrl}
          newTab={header.buttonNewTab}
          className="instagram-icon-link"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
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
          <span className="sr-only">Instagram</span>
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
        className={`menu-toggle${menuOpen ? ' is-open' : ''}`} aria-label={menuOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={menuOpen} aria-controls="mobile-navigation"
        onClick={() => setMenuOpen((open) => !open)}
      >
        <span />
        <span />
        <span />
      </button>
      </div>

      <div
        className={`mobile-menu-layer${menuOpen ? ' is-open' : ''}`}
        aria-hidden={!menuOpen}
        inert={!menuOpen}
      >
        <button
          type="button"
          className="mobile-menu-backdrop"
          aria-label="Close navigation menu"
          tabIndex={-1}
          onClick={closeMenu}
        />

        <nav
          id="mobile-navigation"
          ref={mobileNavRef}
          className="mobile-nav"
          aria-label="Mobile navigation"
        >
        {links(true)}
        </nav>
      </div>
    </header>
  )
}