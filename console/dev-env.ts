import { defineManifest } from '@evandam93/dev-env'

// Locally there is no Access in front, so vinext's dev server serves the pages alone and the Worker's check is proven by its specs.
export default defineManifest({
  services: {
    console: {
      kind: 'process',
      command: ({ port }) => ['node', 'dev.mjs', String(port)],
      sources: [
        'src',
        'dev.mjs',
        'vite.config.ts',
        'local-bindings.ts',
        'postcss.config.mjs',
      ],
      readinessPath: '/',
    },
  },
})
