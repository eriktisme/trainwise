import { defineManifest } from '@evandam93/dev-env'

// Locally there is no Access in front, so vinext's dev server serves the pages alone and the Worker's check is proven by its specs.
export default defineManifest({
  services: {
    console: {
      kind: 'process',
      command: ({ port }) => [
        'pnpm',
        'exec',
        'vite',
        'dev',
        '--port',
        String(port),
        '--strictPort',
        '--host',
        '127.0.0.1',
      ],
      sources: ['src', 'vite.config.ts', 'postcss.config.mjs'],
      readinessPath: '/',
    },
  },
})
