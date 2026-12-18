import { defineManifest } from '@evandam93/dev-env'

export default defineManifest({
  // Tells the launcher it runs for a test, which reaches no Clerk.
  testSettings: { mode: 'test' },
  services: {
    site: {
      kind: 'process',
      // Through dev.mjs, which finds the backend's fake Clerk for the waitlist.
      command: ({ port, settings }) => [
        'node',
        'dev.mjs',
        String(port),
        settings.mode ?? 'dev',
      ],
      sources: [
        'src',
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
