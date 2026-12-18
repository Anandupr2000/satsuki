// Branded 404 for any address that matches no page (Next skips the normal layouts for these, so styles and fonts are imported here).
import '@/styles/tailwind.css'
import '@/styles/globals.scss'
import { Cormorant_Garamond, Karla } from 'next/font/google'
import type { Metadata } from 'next'

const display = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-display' })
const body = Karla({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-body' })

export const metadata: Metadata = { title: 'Page not found — SATSUKI' }

export default function GlobalNotFound() {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        <main className="not-found--full">
          <img src="/satsuki-logo.png" alt="SATSUKI" className="not-found__logo" />
          <p className="eyebrow">404</p>
          <h1 className="not-found__title">This page could not be found</h1>
          <p className="not-found__text">The link may be old or mistyped.</p>
          <a href="/" className="btn not-found__button">Back to the shop</a>
        </main>
      </body>
    </html>
  )
}
