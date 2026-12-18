import type { Metadata } from 'next'
import type { CSSProperties } from 'react'
import { Cormorant_Garamond, Karla } from 'next/font/google'
import '@/styles/tailwind.css'
import '@/styles/globals.scss'
import { CartProvider } from '@/components/CartProvider'
import { SiteProvider } from '@/components/SiteProvider'
import { SmartLink } from '@/components/SmartLink'
import { Header } from '@/components/Header'
import { ErrorReporter } from '@/components/ErrorReporter'
import { UnfinishedOrderToast } from '@/components/UnfinishedOrderToast'
import { getSite } from '@/lib/site'
import { safeCss } from '@/lib/safeCss'
import { getAccountSettings } from '@/lib/accountText'


// Content is edited in the CMS, so render on every request.
export const dynamic = 'force-dynamic'

const display = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-display' })
const body = Karla({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-body' })

export async function generateMetadata(): Promise<Metadata> {
  const { seo } = await getSite()
  return { title: seo.title, description: seo.description }
}

export default async function FrontendLayout({ children }: { children: React.ReactNode }) {
  const site = await getSite()
  const accountSettings = await getAccountSettings()
  const vars = {
    '--paper': site.theme.paper,
    '--band': site.theme.band,
    '--ink': site.theme.ink,
    '--muted': site.theme.muted,
    '--brand': site.theme.brand,
  } as CSSProperties

  return (
    <html lang="en" className={`${display.variable} ${body.variable}`} style={vars}>
      <body>
        {site.customCss && <style id="cms-custom-css" dangerouslySetInnerHTML={{ __html: safeCss(site.customCss) }} />}
        <SiteProvider site={site}>
          <CartProvider>
            <Header accountLabel={accountSettings.general.accountLabel} />
            <main>{children}</main>
            <footer className="grid justify-items-center gap-4 border-t border-line bg-paper px-4 pt-14 pb-14 text-center max-[800px]:pt-[1.8rem] max-[800px]:pb-[2.3rem] max-[600px]:gap-3">
              <img src={site.logoUrl} alt={site.logoAlt} className="h-[2.2rem] w-auto" />
              {site.footer.tagline && <p className="eyebrow text-muted">{site.footer.tagline}</p>}
              {site.footer.links.map((l, i) => (
                <SmartLink key={i} href={l.url} newTab={l.newTab} className="text-[.95rem] text-brand underline underline-offset-4 hover:text-brand-dark">{l.label}</SmartLink>
              ))}
              {site.footer.copyright && <p className="mt-2 mb-0 text-[.8rem] text-muted">{site.footer.copyright.replace('{year}', String(new Date().getFullYear()))}</p>}
            </footer>
            <ErrorReporter />
            <UnfinishedOrderToast text={accountSettings.reminder} />
          </CartProvider>
        </SiteProvider>
      </body>
    </html>
  )
}