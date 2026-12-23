import { defineManifest } from '@evandam93/dev-env'

export default defineManifest({
  testSettings: { mode: 'test' },
  services: {
    site: {
      kind: 'process',
      command: ({ port, settings }) => [
        'node',
        'dev.mjs',
        String(port),
        settings.mode ?? 'dev',
      ],
      sources: [
        'src',
        'content',
        'test-content',
        'content-plugin.ts',
        'share-image.ts',
        'dev.mjs',
        'vite.config.ts',
        'local-bindings.ts',
        'security-headers.json',
        'postcss.config.mjs',
      ],
      readinessPath: '/',
      // The first request compiles the page.
      timeoutMs: 120_000,
    },
  },
})
