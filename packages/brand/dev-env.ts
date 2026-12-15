import { defineManifest } from '@evandam93/dev-env'

export default defineManifest({
  services: {
    brandbook: {
      kind: 'process',
      // --exact-port, since Storybook otherwise moves to a free port dev-env never checks.
      command: ({ port }) => [
        'pnpm',
        'exec',
        'storybook',
        'dev',
        '--port',
        String(port),
        '--exact-port',
        '--host',
        '127.0.0.1',
        '--ci',
      ],
      sources: ['src', '.storybook'],
      readinessPath: '/',
      // A cold start optimises every dependency with Vite before the first page.
      timeoutMs: 120_000,
    },
  },
})
