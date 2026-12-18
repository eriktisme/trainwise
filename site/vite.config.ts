import vinext from 'vinext'
import { defineConfig } from 'vite'

export default defineConfig({
  // dev.mjs gives a test's server its own, beside a developer's.
  cacheDir: process.env.VITE_CACHE_DIR,
  plugins: [
    vinext({
      nextConfig: {
        // The page's one stylesheet goes into its HTML, so nothing blocks the first paint.
        experimental: { inlineCss: true },
        // An hour at most of a stale home page at the edge, past its five fresh minutes.
        expireTime: 3600,
      },
      // The home page is rendered at build, and Website.Vinext seeds it into its cache.
      prerender: true,
    }),
  ],
})
