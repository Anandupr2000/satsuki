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
        <main className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-4 px-6 text-center">
          <img src="/satsuki-logo.png" alt="SATSUKI" className="h-10 w-auto" />
          <p className="eyebrow">404</p>
          <h1 className="text-[2.4rem]">This page could not be found</h1>
          <p className="m-0 text-muted">The link may be old or mistyped.</p>
          <a href="/" className="btn mt-2">Back to the shop</a>
        </main>
      </body>
    </html>
  )
}
