import { join } from 'node:path'

import vinext from 'vinext'
import { defineConfig, type Plugin } from 'vite'

import { content } from './content-plugin'
import securityHeaders from './security-headers.json' with { type: 'json' }

// Alchemy's Cloudflare plugin provides `cloudflare:workers` in the deployed Worker; in Node it is local-bindings.ts.
const localBindings = (): Plugin => {
  let inWorker = false
  return {
    name: 'site:local-bindings',
    enforce: 'pre',
    // Wrangler runs from node_modules, never bundled; nothing in the Worker imports it.
    configEnvironment: (name) =>
      name === 'client' ? undefined : { resolve: { external: ['wrangler'] } },
    configResolved: (config) => {
      inWorker = config.plugins.some(({ name }) =>
        name.startsWith('vite-plugin-cloudflare:')
      )
    },
    resolveId(id) {
      if (inWorker || id !== 'cloudflare:workers') return undefined
      return this.resolve(`${import.meta.dirname}/local-bindings.ts`)
    },
  }
}

// React's development build needs eval for its debugging, so only `vite dev` allows it.
const headersFor = (command: 'serve' | 'build') =>
  command === 'build'
    ? securityHeaders
    : securityHeaders.map(({ key, value }) => ({
        key,
        value: value.replace(
          "script-src 'self'",
          "script-src 'self' 'unsafe-eval'"
        ),
      }))

export default defineConfig(({ command }) => ({
  // dev.mjs gives a test's server its own, beside a developer's.
  cacheDir: process.env.VITE_CACHE_DIR,
  plugins: [
    localBindings(),
    content({
      // A test's server reads made-up content, so no test depends on what is published.
      root: join(import.meta.dirname, process.env.SITE_CONTENT ?? 'content'),
      drafts: command === 'serve' && process.env.SITE_DRAFTS === 'shown',
    }),
    vinext({
      nextConfig: {
        // The page's one stylesheet goes into its HTML, so nothing blocks the first paint.
        experimental: { inlineCss: true },
        // An hour at most of a stale home page at the edge, past its five fresh minutes.
        expireTime: 3600,
        // The CSP allows inline scripts and styles: vinext inlines its RSC payload and the CSS into a cached page, which can carry no per-request nonce.
        headers: async () => [
          { source: '/:path*', headers: headersFor(command) },
        ],
      },
      // The home page is rendered at build, and Website.Vinext seeds it into its cache.
      prerender: true,
    }),
  ],
}))
