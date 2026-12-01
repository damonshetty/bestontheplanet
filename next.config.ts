import { withPayload } from '@payloadcms/next/withPayload'
import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

import { forcesAllNoindex } from './src/lib/indexing-policy'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const forceAllNoindex = forcesAllNoindex(process.env)

const nextConfig: NextConfig = {
  experimental: {
    // Keep the security-advisory check on. 16.4.6 is the patched release.
    agentUpgrade: 'security',
  },
  poweredByHeader: false,
  // The dev server is bound to 0.0.0.0 and opened at 127.0.0.1. Next blocks
  // that host unless it is listed, which also breaks the admin client.
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  turbopack: {
    root: path.resolve(dirname),
  },
  webpack: (webpackConfig) => {
    webpackConfig.resolve.extensionAlias = {
      '.cjs': ['.cts', '.cjs'],
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
    }
    return webpackConfig
  },
  async headers() {
    // The static export ignores this and uses `_headers` instead. On the Node
    // server, proxy.ts sets X-Robots-Tag per path. The blanket rule is only
    // the kill switch, so an allowlisted homepage is not given the header here.
    if (!forceAllNoindex) return []
    return [
      {
        source: '/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
    ]
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
