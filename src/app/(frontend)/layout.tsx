import type { Metadata, Viewport } from 'next'
import type { CSSProperties } from 'react'
import { Cormorant_Garamond, Karla } from 'next/font/google'
import '@/styles/tailwind.css'
import '@/styles/globals.scss'
import { CartProvider } from '@/components/CartProvider'
import { SiteProvider } from '@/components/SiteProvider'
import { RefreshOnNavigate } from '@/components/RefreshOnNavigate'
import { SmartLink } from '@/components/SmartLink'
import { Header } from '@/components/Header'
import { ErrorReporter } from '@/components/ErrorReporter'
import { UnfinishedOrderToast } from '@/components/UnfinishedOrderToast'
import { DraftNotice } from '@/components/DraftNotice'
import { isPreview } from '@/lib/preview'
import { getSite } from '@/lib/site'
import { seoMetadata, siteBase } from '@/lib/seo'
import { safeCss } from '@/lib/safeCss'
import { getAccountSettings } from '@/lib/accountText'


// Content is edited in the CMS, so render on every request.
export const dynamic = 'force-dynamic'

const display = Cormorant_Garamond({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-display' })
const body = Karla({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-body' })

export async function generateViewport(): Promise<Viewport> {
  const site = await getSite()
  return { themeColor: site.theme.brand }
}

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSite()
  const v = site.faviconVersion ? `?v=${encodeURIComponent(site.faviconVersion)}` : ''
  const icons = site.faviconUrl
    ? {
        icon: [16, 32, 48, 96, 192].map((n) => ({ url: `/site-icon/${n}${v}`, sizes: `${n}x${n}`, type: 'image/png' })),
        shortcut: [{ url: `/favicon.ico${v}` }],
        apple: [{ url: `/site-icon/180${v}`, sizes: '180x180', type: 'image/png' }],
      }
    : undefined
  return { metadataBase: siteBase(), ...(icons ? { icons } : {}), ...seoMetadata({ title: site.seo.title, description: site.seo.description, site }) }
}

export default async function FrontendLayout({ children }: { children: React.ReactNode }) {
  const site = await getSite()
  const accountSettings = await getAccountSettings()
  const preview = await isPreview()
  const vars = {
    '--paper': site.theme.paper,
    '--band': site.theme.band,
    '--ink': site.theme.ink,
    '--muted': site.theme.muted,
    '--brand': site.theme.brand,
  } as CSSProperties

  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${display.variable} ${body.variable}`} style={vars}>
      <body>
        {preview && <DraftNotice />}
        {site.customCss && <style id="cms-custom-css" dangerouslySetInnerHTML={{ __html: safeCss(site.customCss) }} />}
        <SiteProvider site={site}>
          <CartProvider>
            <Header accountLabel={accountSettings.general.accountLabel} />
            <main>{children}</main>
            <footer className="site-footer">
              <img src={site.logoUrl} alt={site.logoAlt} {...(site.logoWidth && site.logoHeight ? { width: site.logoWidth, height: site.logoHeight } : {})} loading="lazy" className="site-footer__logo" />
              {site.footer.tagline && <p className="eyebrow site-footer__tagline">{site.footer.tagline}</p>}
              {site.footer.links.map((l, i) => (
                <SmartLink key={i} href={l.url} newTab={l.newTab} className="site-footer__link">{l.label}</SmartLink>
              ))}
              {site.footer.copyright && <p className="site-footer__copyright">{site.footer.copyright.replace('{year}', String(new Date().getFullYear()))}</p>}
            </footer>
            <ErrorReporter />
            <RefreshOnNavigate />
            <UnfinishedOrderToast text={accountSettings.reminder} />
          </CartProvider>
        </SiteProvider>
      </body>
    </html>
  )
}