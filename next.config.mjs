import { withPayload } from '@payloadcms/next/withPayload'

/** @type {import('next').NextConfig} */
const nextConfig = {
    experimental: { globalNotFound: true },
    allowedDevOrigins:[
        "sapphire-advisors-approve-strictly.trycloudflare.com",
        "statements-bonus-scientists-occur.trycloudflare.com"
    ],
    // Only pictures uploaded through the CMS may go through the image optimizer.
    images: { localPatterns: [{ pathname: '/api/media/file/**', search: '?prefix=media' }], minimumCacheTTL: 2592000 },
    async headers() {
        // Uploaded pictures keep their file name for good (a new upload gets a new name), so browsers may keep them for a month.
        return [
            { source: '/(satsuki-logo.png|floral-notify.png)', headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000, stale-while-revalidate=2592000' }] },
            { source: '/api/media/file/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000, stale-while-revalidate=2592000' }] },
        ]
    },
}

const config = withPayload(nextConfig)
const payloadHeaders = config.headers

// Payload adds `Critical-CH: Sec-CH-Prefers-Color-Scheme` to EVERY path (it only needs it for the admin's dark mode). Chrome answers
// Critical-CH by silently loading the page a second time, which cost the storefront ~1s per first visit. Limit those headers to /admin.
config.headers = async () => {
    const all = (await payloadHeaders()) || []
    return all.map((h) => (h.headers.some((x) => x.key === 'Critical-CH') ? { ...h, source: '/admin/:path*' } : h))
}

export default config
