'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useCart } from './CartProvider'
import { useSite } from './SiteProvider'
import { SmartLink } from './SmartLink'

// Styles are Tailwind utilities; the "header" class is kept only as a hook for the reduced-motion rule in the old stylesheet.
const BAR = 'max-[800px]:block max-[800px]:h-[1.5px] max-[800px]:w-full max-[800px]:origin-center max-[800px]:bg-current max-[800px]:[transition:transform_.28s_ease,opacity_.18s_ease]'
const NAV_LINK = 'text-[.78rem] tracking-[.22em] uppercase text-ink hover:text-brand'
const NAV_LINK_DESKTOP = `${NAV_LINK} whitespace-nowrap`
const NAV_LINK_MOBILE = `${NAV_LINK} max-[800px]:flex max-[800px]:min-h-[3.8rem] max-[800px]:items-center max-[800px]:justify-between max-[800px]:border-b max-[800px]:border-line max-[800px]:px-[.1rem] max-[800px]:py-[.85rem] max-[800px]:tracking-[.2em]`
const OUTLINE_BTN = 'border border-muted px-[1.6rem] py-[.8rem] text-[.78rem] tracking-[.22em] uppercase text-ink transition-[background,color] duration-200 hover:border-ink hover:bg-ink hover:text-paper'
const OUTLINE_BTN_DESKTOP = `${OUTLINE_BTN} whitespace-nowrap`
const OUTLINE_BTN_MOBILE = `${OUTLINE_BTN} max-[800px]:mt-4 max-[800px]:flex max-[800px]:min-h-[3.8rem] max-[800px]:items-center max-[800px]:justify-center max-[800px]:border-b-line max-[800px]:px-4 max-[800px]:py-[.9rem] max-[800px]:tracking-[.2em]`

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
          className={mobile ? NAV_LINK_MOBILE : NAV_LINK_DESKTOP}
          onClick={mobile ? closeMenu : undefined}
        >
          {item.label}
        </SmartLink>
      ))}
      <Link href="/cart" className={mobile ? `${NAV_LINK_MOBILE} max-[800px]:mt-[.4rem]` : NAV_LINK_DESKTOP}
        onClick={mobile ? closeMenu : undefined}
      >
        {header.bagLabel}
        {count > 0 && <span className="ml-2 inline-grid h-[1.2rem] min-w-[1.2rem] place-items-center bg-brand px-[.3rem] text-[.68rem] tracking-[0] text-paper">{count}</span>}
      </Link>
      <Link href="/account" className={mobile ? NAV_LINK_MOBILE : NAV_LINK_DESKTOP} onClick={mobile ? closeMenu : undefined}>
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
    <header className="header sticky top-0 z-[60] flex min-h-[5.2rem] items-center justify-between border-b border-line bg-[color-mix(in_srgb,var(--paper)_90%,transparent)] py-[1.2rem] [--mobile-header-height:3.8rem] px-[max(3rem,calc((100vw-1160px)/2))] max-[800px]:h-[4.6rem] max-[800px]:min-h-[4.6rem] max-[800px]:px-4 max-[800px]:py-[.65rem]">
      <Link href="/" aria-label={`${brandName} home`} onClick={closeMenu}>
        <img src={logoUrl} alt={logoAlt} className="block h-[2.35rem] w-auto max-w-[13rem] object-contain max-[800px]:h-8 max-[800px]:max-w-40" />
      </Link>

      <nav className="flex items-center justify-end gap-[clamp(1.2rem,2.5vw,2.5rem)] max-[800px]:hidden" aria-label="Main navigation">
        {links()}
        {/* <Link href="/cart" className="nav-link">
          {header.bagLabel}<span className="bag-count">{count}</span>
        </Link> */}
      </nav>

      
      <div className="hidden items-center gap-4 max-[800px]:flex max-[800px]:justify-end max-[800px]:gap-[.55rem]">
      {header.showButton && (
        <SmartLink
          href={header.buttonUrl}
          newTab={header.buttonNewTab}
          className="max-[800px]:grid max-[800px]:h-[2.3rem] max-[800px]:w-[2.3rem] max-[800px]:place-items-center max-[800px]:text-ink"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="max-[800px]:block max-[800px]:h-[1.45rem] max-[800px]:w-[1.45rem]">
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
        className="max-[800px]:relative max-[800px]:flex max-[800px]:h-10 max-[800px]:w-10 max-[800px]:cursor-pointer max-[800px]:flex-col max-[800px]:justify-center max-[800px]:gap-[.34rem] max-[800px]:border-0 max-[800px]:bg-transparent max-[800px]:p-[.45rem] max-[800px]:text-ink" aria-label={menuOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={menuOpen} aria-controls="mobile-navigation"
        onClick={() => setMenuOpen((open) => !open)}
      >
        <span className={`${BAR} ${menuOpen ? '[transform:translateY(.46rem)_rotate(45deg)]' : ''}`} />
        <span className={`${BAR} ${menuOpen ? 'opacity-0' : ''}`} />
        <span className={`${BAR} ${menuOpen ? '[transform:translateY(-.46rem)_rotate(-45deg)]' : ''}`} />
      </button>
      </div>

      <div
        className={`hidden max-[800px]:invisible max-[800px]:pointer-events-none max-[800px]:fixed max-[800px]:inset-x-0 max-[800px]:top-[var(--mobile-header-height)] max-[800px]:bottom-0 max-[800px]:z-[55] max-[800px]:block${menuOpen ? ' max-[800px]:!visible max-[800px]:!pointer-events-auto' : ''}`}
        aria-hidden={!menuOpen}
        inert={!menuOpen}
      >
        <button
          type="button"
          className={`max-[800px]:absolute max-[800px]:inset-0 max-[800px]:block max-[800px]:h-full max-[800px]:w-full max-[800px]:cursor-default max-[800px]:border-0 max-[800px]:bg-[rgba(35,23,16,.34)] max-[800px]:p-0 max-[800px]:[transition:opacity_.32s_ease,visibility_0s_linear_.38s] ${menuOpen ? 'max-[800px]:opacity-100 max-[800px]:[transition-delay:0s]' : 'max-[800px]:opacity-0'}`}
          aria-label="Close navigation menu"
          tabIndex={-1}
          onClick={closeMenu}
        />

        <nav
          id="mobile-navigation"
          ref={mobileNavRef}
          className={`max-[800px]:absolute max-[800px]:top-0 max-[800px]:right-0 max-[800px]:flex max-[800px]:h-full max-[800px]:max-h-[calc(100dvh-var(--mobile-header-height))] max-[800px]:w-[200px] max-[800px]:flex-col max-[800px]:items-end max-[800px]:gap-0 max-[800px]:overflow-y-auto max-[800px]:overscroll-contain max-[800px]:border-l max-[800px]:border-line max-[800px]:bg-paper max-[800px]:px-[1.4rem] max-[800px]:pt-0 max-[800px]:pb-8 max-[800px]:shadow-[-14px_0_38px_rgba(63,42,28,.12)] max-[800px]:will-change-transform max-[800px]:[transition:transform_.38s_cubic-bezier(.22,.75,.25,1),opacity_.28s_ease] ${menuOpen ? 'max-[800px]:[transform:translate3d(0,0,0)] max-[800px]:opacity-100' : 'max-[800px]:[transform:translate3d(102%,0,0)] max-[800px]:opacity-[.92]'}`}
          aria-label="Mobile navigation"
        >
        {links(true)}
        </nav>
      </div>
    </header>
  )
}