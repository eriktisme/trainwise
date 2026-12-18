import { defineManifest } from '@evandam93/dev-env'

export default defineManifest({
  services: {
    docs: {
      kind: 'process',
      // Through preview.mjs, since Mintlify alone moves to a free port dev-env never checks.
      command: ({ port }) => [
        'pnpm',
        'exec',
        'node',
        'preview.mjs',
        String(port),
      ],
      sources: ['.'],
      readinessPath: '/',
      // A first start downloads Mintlify's preview before it builds the pages.
      timeoutMs: 240_000,
    },
  },
})
