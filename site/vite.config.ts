import vinext from 'vinext'
import { defineConfig } from 'vite'

export default defineConfig({
  // dev.mjs gives a test's server its own, beside a developer's.
  cacheDir: process.env.VITE_CACHE_DIR,
  plugins: [vinext()],
})
