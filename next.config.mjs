import { withPayload } from '@payloadcms/next/withPayload'

/** @type {import('next').NextConfig} */
const nextConfig = {
    experimental: { globalNotFound: true },
    allowedDevOrigins:[
        "sapphire-advisors-approve-strictly.trycloudflare.com",
        "statements-bonus-scientists-occur.trycloudflare.com"
    ]
}

export default withPayload(nextConfig)
