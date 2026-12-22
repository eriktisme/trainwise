import vinext from 'vinext'
import { defineConfig } from 'vite'

// Website.Vinext in backend/alchemy.run.ts adds Alchemy's Cloudflare plugin and deploys worker/index.ts, which checks Access before vinext renders.
export default defineConfig({
  // `@/` is src/, the alias shadcn's components import each other by.
  resolve: { tsconfigPaths: true },
  plugins: [vinext()],
})
