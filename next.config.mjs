import { withPayload } from '@payloadcms/next/withPayload'

/** @type {import('next').NextConfig} */
const nextConfig = {
    allowedDevOrigins:[
        "sapphire-advisors-approve-strictly.trycloudflare.com",
        "statements-bonus-scientists-occur.trycloudflare.com"
    ]
}

export default withPayload(nextConfig)
