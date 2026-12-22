import vinext from 'vinext'
import { defineConfig, type Plugin } from 'vite'

// Alchemy's Cloudflare plugin provides `cloudflare:workers` in the deployed Worker; in Node it is local-bindings.ts.
const localBindings = (): Plugin => {
  let inWorker = false
  return {
    name: 'console:local-bindings',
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

// Website.Vinext in backend/alchemy.run.ts adds Alchemy's Cloudflare plugin and deploys worker/index.ts, which checks Access before vinext renders.
export default defineConfig({
  plugins: [localBindings(), vinext()],
})
