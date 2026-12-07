import { fileURLToPath } from 'node:url'

import { unitConfig } from '@repo/config/vitest/unit'
import { defineConfig } from 'vitest/config'

/*
 * Logic only: pure TypeScript in `*.spec.ts`. Screens and components are
 * covered by the Maestro flows in maestro/, on a simulator.
 */
export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    ...unitConfig.test,
    include: ['src/**/*.spec.ts'],
    passWithNoTests: true,
  },
})
